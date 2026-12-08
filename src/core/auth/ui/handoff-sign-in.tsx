'use client'

import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useState, type ReactNode } from 'react'

import type { HandoffView } from '../handoff/flow'
import { CodeStep, LastError } from './code-step'
import { CaptchaFailed, CaptchaLine, FormStatus, SubmitButton } from './form-parts'
import { ConsentCheck, ConsentLine } from './phone-fields'
import { useAuthForm, type FormAction } from './use-auth-form'
import { validateConsent } from './validate'

export type HandoffActions = { read(token: string): Promise<HandoffView>; send: FormAction; verify: FormAction }

type Props = {
  token: string
  next: string
  actions: HandoffActions
  // Back to the ordinary sign-in: `expired` adds the notice that the link no longer works.
  onLeave(expired: boolean): void
}

const addr = (chunks: ReactNode) => <span className="au-addr">{chunks}</span>

// /login opened from a WeChat hand-off link (ARCHITECTURE §7「微信交接登录」): the account's number,
// masked, one tap to text it a code, the code, and back to the pricing page signed in.
export function HandoffSignIn({ token, next, actions, onLeave }: Props) {
  const t = useTranslations('auth')
  const [view, setView] = useState<HandoffView | null>(null)
  useEffect(() => {
    let live = true
    actions.read(token).then(
      (answer) => live && setView(answer),
      () => live && setView({ status: 'expired' }),
    )
    return () => {
      live = false
    }
  }, [token, actions])
  useEffect(() => {
    if (view?.status === 'expired') onLeave(true)
  }, [view, onLeave])

  const other = (
    <button type="button" className="au-btn au-quiet au-change" onClick={() => onLeave(false)}>
      {t('handoff.other')}
    </button>
  )
  return (
    <section aria-labelledby="au-handoff-title">
      <h1 id="au-handoff-title" className="au-title">
        {t('handoff.title')}
      </h1>
      {view?.status === 'ok' ? (
        <HandoffSteps token={token} view={view} next={next} actions={actions} onLeave={onLeave} other={other} />
      ) : (
        <p className="au-sub" aria-live="polite">{t('handoff.checking')}</p>
      )}
    </section>
  )
}

type StepsProps = Omit<Props, 'token'> & { token: string; view: Extract<HandoffView, { status: 'ok' }>; other: ReactNode }

function HandoffSteps({ token, view, next, actions, onLeave, other }: StepsProps) {
  const t = useTranslations('auth')
  const send = useAuthForm(actions.send, { captcha: true, validate: view.consented ? undefined : validateConsent })
  const gone = send.state.status === 'error' && send.state.code === 'AUTH_HANDOFF_EXPIRED'
  useEffect(() => {
    if (gone) onLeave(true)
  }, [gone, onLeave])
  // The link can also run out, or be spent in another browser, after the text went out: the check
  // and a resend then answer AUTH_HANDOFF_EXPIRED and the ordinary sign-in takes over.
  const onCodeError = useCallback((code: string) => {
    if (code === 'AUTH_HANDOFF_EXPIRED') onLeave(true)
  }, [onLeave])

  if (send.state.status === 'sent') {
    return <CodeStep target={{ masked: view.phone, fields: { token } }} actions={actions} next={next} submitLabel={t('login.submit')} back={other} onError={onCodeError} />
  }
  return (
    <>
      <p className="au-sub">{t.rich('handoff.to', { phone: view.phone, addr })}</p>
      <LastError form={send} />
      <form method="post" onSubmit={send.onSubmit} noValidate className="au-form au-form-gap">
        <input type="hidden" name="token" value={token} />
        {view.consented ? <ConsentLine /> : <ConsentCheck form={send} />}
        <SubmitButton pending={send.pending}>{t('handoff.send')}</SubmitButton>
        <FormStatus form={send} />
        <CaptchaFailed form={send} />
      </form>
      {other}
      <CaptchaLine enabled={send.captchaEnabled} />
    </>
  )
}
