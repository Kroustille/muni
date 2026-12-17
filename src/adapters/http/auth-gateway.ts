import type {
  AuthGateway,
  CodeSignInResult,
  Session,
  SessionState,
} from "@/application/ports/auth-gateway";
import { RemoteStoreError } from "@/application/ports/remote-store";

type CodeRefusal = Exclude<CodeSignInResult, "signed_in">;

/** POST /api/auth/magic-link/code refusals: status and the `error` the body must carry. */
const CODE_REFUSALS: Partial<Record<number, CodeRefusal>> = {
  401: "invalid",
  429: "too_many_attempts",
  403: "not_allowed",
};
const CODE_ERRORS: Record<CodeRefusal, string> = {
  invalid: "invalid_code",
  too_many_attempts: "too_many_attempts",
  not_allowed: "not_allowed",
};

export type HttpAuthGatewayDeps = {
  fetch: typeof globalThis.fetch;
  baseUrl: string;
  navigate: (url: string) => void;
};

function joinUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

/**
 * 023 D1: past this, the session check counts as « server unreachable » (offline behaviour), so a
 * stalled network never holds the app's first sync.
 */
export const SESSION_CHECK_TIMEOUT_MS = 10_000;

/** No answer from the server: offline, a refused connection, or a request stopped by a time limit. */
function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const name =
    typeof error === "object" && error !== null ? (error as { name?: unknown }).name : "";
  return name === "TimeoutError" || name === "AbortError";
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function createHttpAuthGateway(deps: HttpAuthGatewayDeps): AuthGateway {
  const { fetch, baseUrl, navigate } = deps;

  return {
    async startMagicLinkSignIn(email: string): Promise<void> {
      try {
        const response = await fetch(joinUrl(baseUrl, "/api/auth/magic-link"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email }),
          credentials: "include",
        });
        if (response.status === 400) {
          throw new RemoteStoreError("validation");
        }
        if (!response.ok) {
          throw new RemoteStoreError("network", [], `HTTP ${response.status}`);
        }
      } catch (error) {
        if (error instanceof RemoteStoreError) throw error;
        if (isNetworkFailure(error)) throw new RemoteStoreError("network");
        throw error;
      }
    },

    async signInWithCode(email: string, code: string): Promise<CodeSignInResult> {
      try {
        const response = await fetch(joinUrl(baseUrl, "/api/auth/magic-link/code"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, code }),
          credentials: "include",
        });
        if (response.ok) return "signed_in";
        if (response.status === 400) throw new RemoteStoreError("validation");
        const body = (await readJson(response)) as { error?: string } | undefined;
        const result = CODE_REFUSALS[response.status];
        if (result !== undefined && body?.error === CODE_ERRORS[result]) return result;
        throw new RemoteStoreError("network", [], `HTTP ${response.status}`);
      } catch (error) {
        if (error instanceof RemoteStoreError) throw error;
        if (isNetworkFailure(error)) throw new RemoteStoreError("network");
        throw error;
      }
    },

    startGoogleSignIn(): void {
      navigate(joinUrl(baseUrl, "/api/auth/google"));
    },

    async currentSession(): Promise<SessionState> {
      // A timer of our own rather than AbortSignal.timeout: the same clock as every other timer.
      const limit = new AbortController();
      const timer = setTimeout(
        () => limit.abort(new DOMException("Session check timed out", "TimeoutError")),
        SESSION_CHECK_TIMEOUT_MS,
      );
      try {
        const response = await fetch(joinUrl(baseUrl, "/api/auth/session"), {
          credentials: "include",
          signal: limit.signal,
        });
        if (response.status === 401) {
          return { status: "expired" };
        }
        if (!response.ok) {
          throw new RemoteStoreError("network", [], `HTTP ${response.status}`);
        }
        const body = (await readJson(response)) as { userId?: string; email?: string };
        if (!body?.userId || !body.email) {
          return { status: "unauthenticated" };
        }
        const session: Session = { userId: body.userId, email: body.email };
        return { status: "authenticated", session };
      } catch (error) {
        if (error instanceof RemoteStoreError) throw error;
        if (isNetworkFailure(error)) throw new RemoteStoreError("network");
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },

    async signOut(): Promise<void> {
      await fetch(joinUrl(baseUrl, "/api/auth/sign-out"), {
        method: "POST",
        credentials: "include",
      });
    },
  };
}
