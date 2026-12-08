'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { SMS_CODE_MINUTES } from '../phone/phone-number'
import { CodeField } from './code-field'
import { CaptchaFailed, FormStatus, Notice, SubmitButton } from './form-parts'
import { SignupCodeHiddenInput } from './signup-code-context'
import { useAuthForm, type AuthForm, type FormAction } from './use-auth-form'
import { useCooldown } from './use-cooldown'
import { validateCode } from './validate'

// What both actions are told about the number besides the code: the number itself on /login
// (phone-sign-in.tsx), the hand-off reference on the WeChat hand-off (handoff-sign-in.tsx).
export type CodeTarget = { masked: string; fields: Readonly<Record<string, string>> }

type Props = {
  target: CodeTarget
  actions: { send: FormAction; verify: FormAction }
  next: string
  submitLabel: string
  back: ReactNode
  // Every error code the check or a resend answers with (the hand-off leaves on a spent link).
  onError?(code: string): void
}

// Tells `onError` about each new error answer, once.
function useErrorReport(form: AuthForm, onError: Props['onError']) {
  const { state } = form
  useEffect(() => {
    if (state.status === 'error') onError?.(state.code)
  }, [state, onError])
}

const addr = (chunks: ReactNode) => <span className="au-addr">{chunks}</span>

function Hidden({ fields, next }: { fields: CodeTarget['fields']; next: string }) {
  return (
    <>
      {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <input type="hidden" name="next" value={next} />
    </>
  )
}

// The six-digit code after a text went out (ARCHITECTURE §7, T63).
export function CodeStep({ target, actions, next, submitLabel, back, onError }: Props) {
  const t = useTranslations('auth')
  const verify = useAuthForm(actions.verify, { captcha: false, validate: validateCode })
  useErrorReport(verify, onError)
  const [code, setCode] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  // A wrong or expired code: start the six cells again (reset while rendering the new answer,
  // then put the caret back in the effect).
  const [answered, setAnswered] = useState(verify.state)
  const wrongCode = verify.state.status === 'error' && verify.state.code === 'AUTH_OTP_INVALID'
  if (verify.state !== answered) {
    setAnswered(verify.state)
    if (wrongCode) setCode('')
  }
  useEffect(() => {
    inputRef.current?.focus()
  }, [verify.state])

  return (
    <>
      <p className="au-sub au-sent">{t.rich('code.sent', { phone: target.masked, minutes: SMS_CODE_MINUTES, addr })}</p>
      <LastError form={verify} />
      <form method="post" ref={formRef} onSubmit={verify.onSubmit} noValidate className="au-form au-form-gap">
        <Hidden fields={target.fields} next={next} />
        <SignupCodeHiddenInput />
        <CodeField
          form={verify}
          value={code}
          onChange={setCode}
          inputRef={inputRef}
          // After React has written the sixth digit back into the field.
          onComplete={() => requestAnimationFrame(() => formRef.current?.requestSubmit())}
        />
        <SubmitButton pending={verify.pending}>{submitLabel}</SubmitButton>
        <FormStatus form={verify} />
      </form>
      <ResendCode fields={target.fields} next={next} send={actions.send} onError={onError} />
      {back}
    </>
  )
}

// 「重新获取验证码」, with the same 60-second wait the server enforces (sms_request_send).
type ResendProps = { fields: CodeTarget['fields']; next: string; send: FormAction; onError: Props['onError'] }

function ResendCode({ fields, next, send, onError }: ResendProps) {
  const t = useTranslations('auth')
  const resend = useAuthForm(send, { captcha: true })
  useErrorReport(resend, onError)
  const cooldown = useCooldown()
  const { start } = cooldown

  useEffect(() => {
    start()
  }, [start])
  useEffect(() => {
    if (resend.state.status === 'sent') start()
  }, [resend.state, start])

  const waiting = cooldown.left > 0
  return (
    <form method="post" onSubmit={resend.onSubmit} className="au-acts">
      <Hidden fields={fields} next={next} />
      <input type="hidden" name="consent" value="on" />
      <LastError form={resend} />
      <button type="submit" className="au-btn au-ghost" disabled={resend.pending || waiting}>
        {waiting ? t('code.wait', { seconds: cooldown.left }) : t('code.resend')}
      </button>
      <FormStatus form={resend} />
      <CaptchaFailed form={resend} />
    </form>
  )
}

// The last answer's problem, gone while the next answer is on its way.
export function LastError({ form }: { form: AuthForm }) {
  const t = useTranslations('auth')
  return form.errorCode && !form.pending ? <Notice>{t(`errors.${form.errorCode}`)}</Notice> : null
}
