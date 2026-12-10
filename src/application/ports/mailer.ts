export interface SignInMail {
  /** `/auth/verify?token=…`: opens the confirmation page in the browser. */
  link: string;
  /** Six digits, typed in the app instead of opening the link (same token). */
  code: string;
}

export interface Mailer {
  /** Sends the sign-in email (code and link). Rejects when delivery fails. */
  sendMagicLink(email: string, mail: SignInMail): Promise<void>;
}
