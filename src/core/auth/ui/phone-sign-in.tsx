'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'

import type { FormState } from '../flows/form-state'
import { maskPhone, parseMainlandPhone } from '../phone/phone-number'
import { CodeStep, LastError } from './code-step'
import { SignupCodeHiddenInput } from './signup-code-context'
import { CaptchaFailed, FormStatus, SubmitButton } from './form-parts'
import { ConsentCheck, PhoneField } from './phone-fields'
import { useAuthForm, type FormAction } from './use-auth-form'
import { validatePhoneSend } from './validate'

export type PhoneActions = { send: FormAction; verify: FormAction }

type Props = {
  actions: PhoneActions
  next: string
  // The button that enters the code: 「登录」 or 「注册」.
  submitLabel: string
}

// Phone sign-in, the 手机号 tab (ARCHITECTURE §7, T63): number + consent → invisible hCaptcha →
// six-digit code → signed in (a new number signs up). No password.
export function PhoneSignIn({ actions, next, submitLabel }: Props) {
  const t = useTranslations('auth')
  const send = useAuthForm(actions.send, { captcha: true, validate: validatePhoneSend })
  const [phone, setPhone] = useState('')
  // 「换个号码」 puts this answer aside; the next send brings a new one.
  const [setAside, setSetAside] = useState<FormState | null>(null)

  if (send.state.status === 'sent' && send.state !== setAside) {
    const parsed = parseMainlandPhone(phone)
    const target = { masked: maskPhone(parsed?.digits), fields: { phone: parsed?.e164 ?? '' } }
    const back = (
      <button type="button" className="au-btn au-quiet au-change" onClick={() => setSetAside(send.state)}>
        {t('code.change')}
      </button>
    )
    return <CodeStep target={target} actions={actions} next={next} submitLabel={submitLabel} back={back} />
  }
  return (
    <>
      <LastError form={send} />
      <form method="post" onSubmit={send.onSubmit} noValidate className="au-form au-form-gap">
        <input type="hidden" name="next" value={next} />
        <SignupCodeHiddenInput />
        <PhoneField form={send} value={phone} onChange={setPhone} />
        <ConsentCheck form={send} />
        <SubmitButton pending={send.pending}>{t('phone.send')}</SubmitButton>
        <FormStatus form={send} />
        <CaptchaFailed form={send} />
      </form>
    </>
  )
}
