"use client";

import { useEffect, useState, type FormEvent } from "react";
import { RemoteStoreError } from "@/application/ports/remote-store";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { getAuthGateway, getSessionUseCases } from "@/composition/client";
import {
  SIGN_IN_CODE_LENGTH,
  SIGN_IN_CODE_MAX_ATTEMPTS,
  signInCodeFieldValue,
} from "@/domain/sign-in-code";
import { t } from "@/i18n";
import { clearPendingCode, loadPendingCode, savePendingCode } from "./pending-code";
import { signInWithCodeThenOpenApp, startGoogleSignIn } from "./sign-in-mark";

/** Why the user landed back here: used link, email not invited yet, or a failed sign-in. */
export type SignInNotice = "linkExpired" | "notAllowed" | "failed";

export type SignInFormProps = {
  notice: SignInNotice | null;
  googleSignInEnabled: boolean;
};

/** Why the last code attempt did not sign in; the server never says more than "invalid". */
type CodeProblem = "invalid" | "tooManyTries" | "throttled" | "notAllowed" | "failed";

const CODE_PROBLEM_MESSAGE: Record<Exclude<CodeProblem, "notAllowed">, string> = {
  invalid: t("signIn.codeInvalid"),
  tooManyTries: t("signIn.codeTooManyTries"),
  throttled: t("signIn.codeThrottled"),
  failed: t("signIn.error"),
};

/** navigator.onLine, kept current; the setter records a failed request seen offline. */
function useOffline() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  return [offline, setOffline] as const;
}

/** 023: the app's next open waits for the server (another account may be signing in). */
const markSignIn = () => getSessionUseCases().then((session) => session.noteSignIn());

const isNetworkError = (error: unknown) =>
  error instanceof RemoteStoreError && error.kind === "network";
const isValidationError = (error: unknown) =>
  error instanceof RemoteStoreError && error.kind === "validation";

/**
 * Email, then the code from the sign-in mail on the same screen: an installed PWA (iOS keeps
 * its cookies apart from Safari, where the mailed link opens) signs in without leaving the
 * app. The link in the same mail keeps working in a browser.
 */
export function SignInForm({ notice, googleSignInEnabled }: SignInFormProps) {
  const [email, setEmail] = useState("");
  /** Address the code was sent to; set, the screen shows the code step. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  /** Address of a code sent before the app was reloaded, still valid. */
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState(false);
  const [offline, setOffline] = useOffline();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const pending = loadPendingCode();
    if (pending === null) return;
    setPendingEmail(pending);
    setEmail((current) => (current === "" ? pending : current));
  }, []);

  async function sendCode(address: string): Promise<boolean> {
    setSubmitError(false);
    try {
      await (await getAuthGateway()).startMagicLinkSignIn(address);
      savePendingCode(address);
      setPendingEmail(address);
      return true;
    } catch (error) {
      if (isNetworkError(error)) setOffline(true);
      else setSubmitError(true);
      return false;
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (offline || submitting) return;
    setSubmitting(true);
    const address = email.trim();
    if (await sendCode(address)) setSentTo(address);
    setSubmitting(false);
  }

  if (sentTo !== null) {
    return (
      <CodeStep
        email={sentTo}
        offline={offline}
        onOffline={() => setOffline(true)}
        onResend={() => sendCode(sentTo)}
        onOtherAddress={() => {
          clearPendingCode();
          setPendingEmail(null);
          setSentTo(null);
        }}
      />
    );
  }

  const trimmed = email.trim();
  const canEnterCode =
    pendingEmail !== null && trimmed.toLowerCase() === pendingEmail.toLowerCase();

  return (
    <div className="flex w-full max-w-sm flex-col gap-4">
      <h1>{t("signIn.title")}</h1>

      {notice === "linkExpired" ? (
        <p className="text-sm text-erreur" role="status">
          {t("signIn.linkExpired")}
        </p>
      ) : null}

      {notice === "notAllowed" ? (
        <p className="text-sm text-encre" role="status">
          {t("signIn.notAllowed")}
        </p>
      ) : null}

      {notice === "failed" ? (
        <p className="text-sm text-erreur" role="alert">
          {t("signIn.error")}
        </p>
      ) : null}

      {offline ? (
        <p className="text-sm text-sourdine" role="status">
          {t("signIn.offline")}
        </p>
      ) : null}

      {submitError ? (
        <p className="text-sm text-erreur" role="alert">
          {t("signIn.error")}
        </p>
      ) : null}

      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField
          label={t("signIn.email")}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          value={email}
          disabled={offline || submitting}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" disabled={offline || submitting || trimmed === ""}>
          {t("signIn.sendLink")}
        </Button>
      </form>

      {canEnterCode ? (
        <Button
          type="button"
          variant="quiet"
          disabled={submitting}
          onClick={() => setSentTo(pendingEmail)}
        >
          {t("signIn.haveCode")}
        </Button>
      ) : null}

      {googleSignInEnabled ? (
        <Button
          type="button"
          variant="secondary"
          disabled={offline || submitting}
          onClick={() =>
            void startGoogleSignIn({
              mark: markSignIn,
              start: () => void getAuthGateway().then((gateway) => gateway.startGoogleSignIn()),
            })
          }
        >
          {t("signIn.google")}
        </Button>
      ) : null}
    </div>
  );
}

type CodeStepProps = {
  email: string;
  offline: boolean;
  onOffline: () => void;
  /** Sends a new mail (new code and link); false when it could not be sent. */
  onResend: () => Promise<boolean>;
  onOtherAddress: () => void;
};

function CodeStep({ email, offline, onOffline, onResend, onOtherAddress }: CodeStepProps) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  /** Wrong answers for the current code, counted here: the server does not tell. */
  const [failures, setFailures] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  const spent = failures >= SIGN_IN_CODE_MAX_ATTEMPTS;
  const busy = verifying || resending;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (offline || busy || spent || code.length !== SIGN_IN_CODE_LENGTH) return;
    setVerifying(true);
    setProblem(null);
    try {
      const result = await signInWithCodeThenOpenApp(
        {
          mark: markSignIn,
          signInWithCode: async (address, value) =>
            (await getAuthGateway()).signInWithCode(address, value),
          openApp: () => {
            clearPendingCode();
            // A full load, like the link's redirect: the app starts with the new session.
            window.location.replace("/");
          },
        },
        email,
        code,
      );
      if (result === "signed_in") return;
      if (result === "invalid") {
        const count = failures + 1;
        setFailures(count);
        setProblem(count >= SIGN_IN_CODE_MAX_ATTEMPTS ? "tooManyTries" : "invalid");
      } else {
        setProblem(result === "too_many_attempts" ? "throttled" : "notAllowed");
      }
    } catch (error) {
      if (isNetworkError(error) && !navigator.onLine) onOffline();
      else setProblem(isValidationError(error) ? "invalid" : "failed");
    }
    setVerifying(false);
  }

  async function resend() {
    if (offline || busy) return;
    setResending(true);
    setResent(false);
    if (await onResend()) {
      setCode("");
      setFailures(0);
      setProblem(null);
      setResent(true);
    } else if (navigator.onLine) {
      setProblem("failed");
    }
    setResending(false);
  }

  const fieldError =
    problem === null || problem === "notAllowed" ? undefined : CODE_PROBLEM_MESSAGE[problem];

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h1>{t("signIn.title")}</h1>
        {/* The address on its own line, so it only wraps when it cannot fit at all. */}
        <div role="status" className="flex flex-col gap-1">
          <p className="text-base text-sourdine">{t("signIn.linkSent")}</p>
          <strong className="text-lg font-semibold break-words text-encre">{email}</strong>
        </div>
        {resent ? (
          <p className="text-sm text-sourdine" role="status">
            {t("signIn.codeResent")}
          </p>
        ) : null}
        {offline ? (
          <p className="text-sm text-sourdine" role="status">
            {t("signIn.offline")}
          </p>
        ) : null}
        {problem === "notAllowed" ? (
          <p className="text-sm text-encre" role="status">
            {t("signIn.notAllowed")}
          </p>
        ) : null}
      </div>

      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField
          label={t("signIn.code")}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          autoFocus
          value={code}
          error={fieldError}
          disabled={offline || spent}
          onChange={(event) => setCode(signInCodeFieldValue(event.target.value))}
          // The indent balances the spacing tracking adds after the last digit.
          className="indent-[0.3em] text-center font-display text-2xl font-bold tracking-[0.3em] tabular-nums"
        />
        <Button
          type="submit"
          size="lg"
          fullWidth
          disabled={offline || busy || spent || code.length !== SIGN_IN_CODE_LENGTH}
        >
          {t("signIn.codeSubmit")}
        </Button>
      </form>

      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="quiet"
          fullWidth
          disabled={offline || busy}
          onClick={() => void resend()}
        >
          {t("signIn.resendCode")}
        </Button>
        <Button type="button" variant="quiet" fullWidth disabled={busy} onClick={onOtherAddress}>
          {t("signIn.otherAddress")}
        </Button>
      </div>
    </div>
  );
}
