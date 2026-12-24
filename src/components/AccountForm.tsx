"use client"
import { useId, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { resendVerification } from '@/lib/session'

// The parts the forms of the email login share (sign-in, sign-up, the reset of a password). The forms
// name method="post": one submitted before React runs would otherwise put the password in the URL.

type FieldProps = {
  label: string
  name: string
  type: 'email' | 'password'
  autoComplete: 'email' | 'current-password' | 'new-password'
  value: string
  onChange: (value: string) => void
  /** The field's problem, shown under it and tied to it (aria-invalid, aria-describedby). */
  error?: string
  hint?: string
  disabled?: boolean
}

export function FormField({ label, name, type, autoComplete, value, onChange, error, hint, disabled }: FieldProps) {
  const id = useId()
  const described = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ')
  return <div className="space-y-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} name={name} type={type} autoComplete={autoComplete} value={value} disabled={disabled}
      autoCapitalize="none" spellCheck={false}
      aria-invalid={error ? true : undefined} aria-describedby={described || undefined}
      onChange={event => onChange(event.target.value)} className="h-10" />
    {hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
    {error && <p id={`${id}-error`} className="text-sm text-destructive">{error}</p>}
  </div>
}

/** A form's outcome: an alert for a failure, a status for a success. */
export function FormMessage({ kind, children }: { kind: 'error' | 'done', children: React.ReactNode }) {
  return kind === 'error'
    ? <p role="alert" className="text-sm text-destructive">{children}</p>
    : <p role="status" className="text-sm">{children}</p>
}

/** A link to another page of the email login. */
export function FormLink({ href, children }: { href: string, children: React.ReactNode }) {
  return <Link className="text-sm underline underline-offset-4" href={href}>{children}</Link>
}

/** path with the page to come back to in its query, unless it is the default. */
export const withReturnTo = (path: string, returnTo: string) =>
  returnTo === '/home' ? path : `${path}?returnTo=${encodeURIComponent(returnTo)}`

/** The button that mails the confirmation link to email again, and what came of it. */
export function ResendVerification({ email, returnTo }: { email: string, returnTo: string }) {
  const t = useTranslations('auth')
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'limited' | 'failed'>('idle')
  return <div className="space-y-2">
    <Button type="button" variant="outline" size="lg" disabled={state === 'busy'} onClick={async () => {
      setState('busy')
      try { setState(await resendVerification(email, returnTo)) } catch { setState('failed') }
    }}>{t('resend')}</Button>
    {state === 'sent' && <FormMessage kind="done">{t('resent')}</FormMessage>}
    {(state === 'limited' || state === 'failed') && <FormMessage kind="error">{t(state)}</FormMessage>}
  </div>
}
