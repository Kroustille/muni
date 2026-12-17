import { afterEach, describe, expect, it, vi } from "vitest";

import type { CodeSignInResult } from "@/application/ports/auth-gateway";
import {
  confirmMagicLink,
  SIGN_IN_MARK_WAIT_MS,
  signInWithCodeThenOpenApp,
  startGoogleSignIn,
} from "@/app/(auth)/sign-in/sign-in-mark";

/**
 * 023 US1-4: every way into the app after a sign-in sets the mark first, so the next open waits
 * for the server (another account may have signed in). The mark never blocks a sign-in.
 */

type MarkOutcome = "ok" | "fail" | "hang";

function setup(outcome: MarkOutcome = "ok", codeResult: CodeSignInResult = "signed_in") {
  const log: string[] = [];
  const mark = vi.fn(async () => {
    log.push("mark");
    if (outcome === "fail") throw new Error("IndexedDB unavailable");
    if (outcome === "hang") return new Promise<void>(() => {});
    log.push("marked");
  });
  return {
    log,
    mark,
    signInWithCode: vi.fn(async () => {
      log.push("code");
      return codeResult;
    }),
    openApp: vi.fn(() => {
      log.push("open-app");
    }),
    start: vi.fn(() => {
      log.push("google");
    }),
    submit: vi.fn(() => {
      log.push("submit");
    }),
  };
}

describe("the sign-in mark on each sign-in path", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("the code form marks the device before the code can set a session cookie", async () => {
    const deps = setup();
    expect(await signInWithCodeThenOpenApp(deps, "a@b.co", "482913")).toBe("signed_in");
    expect(deps.signInWithCode).toHaveBeenCalledWith("a@b.co", "482913");
    expect(deps.log).toEqual(["mark", "marked", "code", "open-app"]);
  });

  it("the code form stays on the page when the code is refused", async () => {
    const deps = setup("ok", "invalid");
    expect(await signInWithCodeThenOpenApp(deps, "a@b.co", "000000")).toBe("invalid");
    expect(deps.openApp).not.toHaveBeenCalled();
  });

  it("the Google button marks the device before it leaves for the provider", async () => {
    const deps = setup();
    await startGoogleSignIn(deps);
    expect(deps.log).toEqual(["mark", "marked", "google"]);
  });

  it("the /auth/verify confirm marks the device before it posts the link", async () => {
    const deps = setup();
    await confirmMagicLink(deps);
    expect(deps.log).toEqual(["mark", "marked", "submit"]);
  });

  it("a failing mark never blocks a sign-in", async () => {
    const code = setup("fail");
    expect(await signInWithCodeThenOpenApp(code, "a@b.co", "482913")).toBe("signed_in");
    expect(code.log).toEqual(["mark", "code", "open-app"]);

    const google = setup("fail");
    await startGoogleSignIn(google);
    expect(google.start).toHaveBeenCalledOnce();

    const link = setup("fail");
    await confirmMagicLink(link);
    expect(link.submit).toHaveBeenCalledOnce();
  });

  it("a mark that never ends lets the sign-in go on after a short wait", async () => {
    vi.useFakeTimers();
    const deps = setup("hang");
    const done = confirmMagicLink(deps);

    await vi.advanceTimersByTimeAsync(SIGN_IN_MARK_WAIT_MS - 1);
    expect(deps.submit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(deps.submit).toHaveBeenCalledOnce();
  });

  it("waits a second at most", () => {
    expect(SIGN_IN_MARK_WAIT_MS).toBe(1_000);
  });
});
