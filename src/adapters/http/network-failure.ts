import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";

/** 023 D3: a sync request (a push, or one pull page) gives up after this long. */
export const SYNC_REQUEST_TIMEOUT_MS = 20_000;

const TIMEOUT = "TimeoutError";

/** Statuses whose answer has no body (a `Response` refuses one). */
const NULL_BODY_STATUSES = new Set([101, 103, 204, 205, 304]);

function errorName(error: unknown): unknown {
  return typeof error === "object" && error !== null
    ? (error as { name?: unknown }).name
    : undefined;
}

/** `fetch` got no answer: offline or refused (`TypeError`), out of time, or aborted. */
export function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const name = errorName(error);
  return name === TIMEOUT || name === "AbortError";
}

/**
 * The sync error for a request that got no answer, or `undefined` for any other failure. Both
 * kinds are network errors, so every outbox keeps its rows; a time out also ends the group's run.
 */
export function noAnswerError(error: unknown): RemoteStoreError | undefined {
  if (errorName(error) === TIMEOUT) return new RequestTimeoutError();
  if (isNetworkFailure(error)) return new RemoteStoreError("network");
  return undefined;
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  if (typeof AbortSignal.any === "function") return AbortSignal.any(signals);
  const merged = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      merged.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", () => merged.abort(signal.reason), { once: true });
  }
  return merged.signal;
}

/**
 * `fetch` under a time limit for the whole request, body included (023 FR-011): past `timeoutMs`
 * it rejects with a `TimeoutError`, and a caller's own signal still aborts it. The answer comes
 * back read in full, so the limit ends with its request and never fires into a later one.
 */
export function withTimeLimit(
  fetch: typeof globalThis.fetch,
  timeoutMs: number = SYNC_REQUEST_TIMEOUT_MS,
): typeof globalThis.fetch {
  return async (input, init) => {
    const limit = new AbortController();
    const timer = setTimeout(
      () => limit.abort(new DOMException(`No answer within ${timeoutMs} ms`, TIMEOUT)),
      timeoutMs,
    );
    const signal = init?.signal ? anySignal([init.signal, limit.signal]) : limit.signal;
    try {
      const response = await fetch(input, { ...init, signal });
      const body = await response.text();
      return new Response(NULL_BODY_STATUSES.has(response.status) ? null : body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } finally {
      clearTimeout(timer);
    }
  };
}
