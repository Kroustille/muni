export type Session = { userId: string; email: string };

export type SessionState =
  | { status: "authenticated"; session: Session }
  | { status: "expired" }
  | { status: "unauthenticated" };

/**
 * A sign-in code attempt: the session cookie is set ("signed_in"); the code is wrong,
 * expired, used or locked, or the email has none ("invalid", never more precise); too many
 * attempts for now; or a right code for an email that may not sign up.
 */
export type CodeSignInResult = "signed_in" | "invalid" | "too_many_attempts" | "not_allowed";

export interface AuthGateway {
  startMagicLinkSignIn(email: string): Promise<void>;
  /** Signs in with the code of the sign-in mail, without leaving the page (installed PWA). */
  signInWithCode(email: string, code: string): Promise<CodeSignInResult>;
  startGoogleSignIn(): void;
  currentSession(): Promise<SessionState>;
  signOut(): Promise<void>;
}
