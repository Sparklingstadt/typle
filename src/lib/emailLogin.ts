// The email login (an address and a password), as both the server and the screens know it. It is offered only where the
// app can send mail: src/server/betterAuth.ts answers it, and the sign-in page shows its fields, only then.

/** Whether the email login can be offered: its mails need the Resend key and the sender. */
export const emailLoginConfigured = (env: Record<string, string | undefined> = process.env) =>
  !!env.RESEND_API_KEY && !!env.TYPLE_MAIL_FROM

/** What the account ID of this login starts with (email:<UUID>), the owner_id of the account's data. */
export const ACCOUNT_PREFIX = 'email:'
/** Whether an account is one of this login, the only ones with a password. */
export const isEmailAccount = (accountId: string | undefined) => accountId?.startsWith(ACCOUNT_PREFIX) === true

/** The length of a password. */
export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 128

/**
 * Whether password may not be set as a new one: it is too short or too long, or lacks a letter (A-Z, a-z), a digit or a
 * symbol (punctuation; a space is none). Only a password being set is held to it, never one that signs in: those of
 * before v2.78.0 had only the length.
 */
export const passwordProblem = (password: string) => password.length < PASSWORD_MIN || password.length > PASSWORD_MAX
  || ![/[A-Za-z]/, /[0-9]/, /[\p{P}\p{S}]/u].every(kind => kind.test(password))

/**
 * The address text stands for, trimmed and lower-cased so that one address is one account, or null when it has no form of
 * an address or is under .invalid: those are the made-up addresses of the other logins (src/server/authUser.ts), and a
 * password must never be set on one.
 */
export function realEmail(text: string): string | null {
  const email = text.trim().toLowerCase()
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email)) return null
  return email.endsWith('.invalid') ? null : email
}
