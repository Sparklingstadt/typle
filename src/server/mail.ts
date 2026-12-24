import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from '../i18n/config'
import en from '../messages/en/mail.json'
import fr from '../messages/fr/mail.json'
import ja from '../messages/ja/mail.json'
import ru from '../messages/ru/mail.json'
import zhCN from '../messages/zh-CN/mail.json'
import zhTW from '../messages/zh-TW/mail.json'

// The mails of the email login, sent with Resend: the link that confirms an address, the link that resets a password,
// and the notice that an address has an account already. Their texts are in src/messages/<locale>/mail.json, read here
// directly rather than through next-intl, because a mail is sent after its request was answered.

const texts: Record<Locale, typeof ja> = { ja, en, 'zh-CN': zhCN, 'zh-TW': zhTW, ru, fr }

export type Mail = { subject: string, text: string }

const mail = (kind: keyof typeof ja) => (locale: Locale, link: string): Mail => {
  const { subject, body } = texts[locale][kind]
  // A function, so that a $ in the link is not a replacement pattern.
  return { subject, text: body.replace('{link}', () => link) }
}

/** The mail that asks to confirm the address with link. */
export const verifyMail = mail('verify')
/** The mail with the link that sets a new password. */
export const resetMail = mail('reset')
/** The mail to an address that was signed up again though it has an account; link is the sign-in page. */
export const registeredMail = mail('registered')

/** The language the screen of request is shown in (its cookie), which its mail is written in; Japanese without one. */
export function mailLocale(request: Request | undefined): Locale {
  for (const part of (request?.headers.get('cookie') ?? '').split(';')) {
    const [name, value] = part.trim().split('=')
    if (name === LOCALE_COOKIE && isLocale(value)) return value
  }
  return defaultLocale
}

const RESEND_URL = 'https://api.resend.com/emails'

/**
 * Sends a plain-text mail with Resend (RESEND_API_KEY, from TYPLE_MAIL_FROM; TYPLE_RESEND_URL replaces the endpoint in
 * tests). Throws when either is not set or Resend does not answer 2xx. The error tells only the status, never the
 * mail, so that a report of it cannot carry an address or a link's token.
 */
export async function sendMail(to: string, { subject, text }: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY
  const from = process.env.TYPLE_MAIL_FROM
  if (!key || !from) throw new Error('mail is not configured')
  const response = await fetch(process.env.TYPLE_RESEND_URL || RESEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  })
  // Drain the body so that the connection can be reused.
  await response.arrayBuffer().catch(() => undefined)
  if (!response.ok) throw new Error(`mail was not sent: Resend answered ${response.status}`)
}
