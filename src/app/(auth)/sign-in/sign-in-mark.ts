import type { CodeSignInResult } from "@/application/ports/auth-gateway";
import { settledWithin } from "@/application/session";

/**
 * 023 US1-4: each sign-in path marks the device before a session cookie can change, so the
 * app's next open waits for the server instead of showing the device's data, which may belong
 * to another account. The mark is a safeguard, never a gate: past this wait, or when the device
 * cannot store it, the sign-in goes on (the session check still wipes before any push).
 */
export const SIGN_IN_MARK_WAIT_MS = 1_000;

/** Stores the mark on the device (`SessionUseCases.noteSignIn`). */
export type SignInMark = () => Promise<void>;

function markDevice(mark: SignInMark): Promise<void> {
  return settledWithin(mark, SIGN_IN_MARK_WAIT_MS);
}

/** The code form on /sign-in: the mark, the code, then a full load of the app on success. */
export async function signInWithCodeThenOpenApp(
  deps: {
    mark: SignInMark;
    signInWithCode(email: string, code: string): Promise<CodeSignInResult>;
    openApp(): void;
  },
  email: string,
  code: string,
): Promise<CodeSignInResult> {
  await markDevice(deps.mark);
  const result = await deps.signInWithCode(email, code);
  if (result === "signed_in") deps.openApp();
  return result;
}

/** « Continuer avec Google »: the mark, then the provider (its callback lands on the app). */
export async function startGoogleSignIn(deps: { mark: SignInMark; start(): void }): Promise<void> {
  await markDevice(deps.mark);
  deps.start();
}

/** « Continuer » on /auth/verify: the mark, then the form's POST (it lands on the app). */
export async function confirmMagicLink(deps: { mark: SignInMark; submit(): void }): Promise<void> {
  await markDevice(deps.mark);
  deps.submit();
}
