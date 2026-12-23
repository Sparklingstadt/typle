// The email login (an address and a password), as both the server and the screens know it. It is offered only where the
// app can send mail: src/server/betterAuth.ts answers it, and the sign-in page shows its fields, only then.

/** Whether the email login can be offered: its mails need the Resend key and the sender. */
export const emailLoginConfigured = (env: Record<string, string | undefined> = process.env) =>
  !!env.RESEND_API_KEY && !!env.TYPLE_MAIL_FROM
