// The email login (an address and a password), as both the server and the screens know it. It is offered only where the
// app can send mail: src/server/betterAuth.ts answers it, and the sign-in page shows its fields, only then.

/** Whether the email login can be offered: its mails need the Resend key and the sender. */
export const emailLoginConfigured = (env: Record<string, string | undefined> = process.env) =>
  !!env.RESEND_API_KEY && !!env.TYPLE_MAIL_FROM

/** The length of a password. */
export const PASSWORD_MIN = 10
export const PASSWORD_MAX = 128

/** Whether password is too short or too long. */
export const passwordProblem = (password: string) => password.length < PASSWORD_MIN || password.length > PASSWORD_MAX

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
