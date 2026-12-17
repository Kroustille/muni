import { describe, expect, it } from "vitest";

import type { LocalOpenResult, OpenResult } from "@/application/session";
import { OPENING_SCREEN_DELAY_MS, openSession } from "@/components/session-gate-flow";

/** 023 US1: what `SessionGate` does at launch, step by step. */

function deferred<T>() {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(local: LocalOpenResult) {
  const log: string[] = [];
  const check = deferred<OpenResult>();
  let stopped = false;
  const run = openSession({
    openLocal: async () => {
      log.push("open-local");
      return local;
    },
    confirm: () => {
      log.push("confirm");
      return check.promise;
    },
    startSync: async () => {
      log.push("sync");
    },
    show: (reauthRequired) => {
      log.push(reauthRequired ? "show+banner" : "show");
    },
    toSignIn: () => {
      log.push("sign-in");
    },
    stopped: () => stopped,
  });
  return {
    log,
    run,
    answer: async (result: OpenResult) => {
      check.resolve(result);
      await run;
    },
    stop: () => {
      stopped = true;
    },
  };
}

const LOCAL: LocalOpenResult = { status: "local", userId: "user-alice" };
const READY: OpenResult = { status: "ready", userId: "user-alice", reauthRequired: false };

describe("openSession", () => {
  it("shows local data before the session check answers, and syncs only after it", async () => {
    const gate = setup(LOCAL);
    await tick();
    expect(gate.log).toEqual(["open-local", "show", "confirm"]);

    await gate.answer(READY);
    expect(gate.log).toEqual(["open-local", "show", "confirm", "sync", "show"]);
  });

  it("adds the re-auth banner over the page already shown when the session expired", async () => {
    const gate = setup(LOCAL);
    await gate.answer({ ...READY, reauthRequired: true });
    expect(gate.log).toEqual(["open-local", "show", "confirm", "sync", "show+banner"]);
  });

  it("never syncs when the check finds another account: the device restarts clean", async () => {
    const gate = setup(LOCAL);
    await gate.answer({ status: "restarting" });
    expect(gate.log).toEqual(["open-local", "show", "confirm"]);
  });

  it("right after a sign-in, shows nothing of the device until the server answered", async () => {
    const gate = setup({ status: "needs-server" });
    await tick();
    expect(gate.log).toEqual(["open-local", "confirm"]);

    await gate.answer(READY);
    expect(gate.log).toEqual(["open-local", "confirm", "sync", "show"]);
  });

  it("right after a sign-in with another account, shows nothing and never syncs", async () => {
    const gate = setup({ status: "needs-server" });
    await gate.answer({ status: "restarting" });
    expect(gate.log).toEqual(["open-local", "confirm"]);
  });

  it("sends a device without an account to sign in", async () => {
    const gate = setup({ status: "needs-server" });
    await gate.answer({ status: "sign-in-required", offline: false });
    expect(gate.log).toEqual(["open-local", "confirm", "sign-in"]);
  });

  it("does nothing more once the gate is gone", async () => {
    const gate = setup(LOCAL);
    await tick();
    gate.stop();
    await gate.answer(READY);
    expect(gate.log).toEqual(["open-local", "show", "confirm"]);
  });

  it("shows the waiting screen only past 300 ms (D5)", () => {
    expect(OPENING_SCREEN_DELAY_MS).toBe(300);
  });
});
