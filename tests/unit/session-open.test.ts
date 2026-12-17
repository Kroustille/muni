import { afterEach, describe, expect, it, vi } from "vitest";

import type { SessionState } from "@/application/ports/auth-gateway";
import type { LocalDataRestart, LocalDataWiper } from "@/application/ports/local-data-wiper";
import { createSessionUseCases } from "@/application/session";

import { FakeAuthGateway } from "../helpers/fake-auth-gateway";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

/** 023 US1: the open on local data (`openLocal`), then the server's word (`confirm`). */

class CountingGateway extends FakeAuthGateway {
  sessionChecks = 0;
  /** Set, the next checks wait for it instead of answering at once. */
  pending: Promise<SessionState> | undefined;
  override async currentSession(): Promise<SessionState> {
    this.sessionChecks += 1;
    if (this.pending) return this.pending;
    return super.currentSession();
  }
}

class FakeWiper implements LocalDataWiper {
  readonly wipes: LocalDataRestart[] = [];
  constructor(private readonly log: string[]) {}
  async wipeLocalData(then: LocalDataRestart): Promise<void> {
    this.log.push("wipe");
    this.wipes.push(then);
  }
}

function setup({ online = true }: { online?: boolean } = {}) {
  const log: string[] = [];
  const gateway = new CountingGateway();
  const repository = new InMemoryItemRepository();
  const connectivity = {
    online,
    isOnline() {
      return this.online;
    },
    onChange: () => () => {},
  };
  const localData = new FakeWiper(log);
  const useCases = createSessionUseCases({
    gateway,
    meta: repository.meta,
    connectivity,
    localData,
    pendingWrites: { countPendingWrites: async () => 0 },
    sync: {
      flushPendingWrites: async () => {
        log.push("flush");
      },
    },
  });
  return { gateway, meta: repository.meta, connectivity, localData, log, useCases };
}

const ALICE = { userId: "user-alice", email: "alice@example.com" };
const BOB = { userId: "user-bob", email: "bob@example.com" };

describe("openLocal (023 FR-001): the device alone decides whether to wait", () => {
  it("needs the server on a device that never signed in", async () => {
    const { useCases, gateway } = setup();
    expect(await useCases.openLocal()).toEqual({ status: "needs-server" });
    expect(gateway.sessionChecks).toBe(0);
  });

  it("needs the server when a sign-out left a blank user id", async () => {
    const { useCases, meta } = setup();
    await meta.set("userId", "");
    expect(await useCases.openLocal()).toEqual({ status: "needs-server" });
  });

  it("needs the server right after a sign-in, even with a stored account", async () => {
    const { useCases, meta } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");
    expect(await useCases.openLocal()).toEqual({ status: "needs-server" });
  });

  it("opens on local data when the device holds the account, without any request", async () => {
    const { useCases, meta, gateway } = setup();
    await meta.set("userId", ALICE.userId);
    expect(await useCases.openLocal()).toEqual({ status: "local", userId: ALICE.userId });
    expect(gateway.sessionChecks).toBe(0);
  });

  it("opens on local data once a check has cleared the mark", async () => {
    const { useCases, meta } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "");
    expect(await useCases.openLocal()).toEqual({ status: "local", userId: ALICE.userId });
  });
});

describe("noteSignIn (023 sign-in mark)", () => {
  it("makes the next open wait for the server", async () => {
    const { useCases, meta } = setup();
    await meta.set("userId", ALICE.userId);
    await useCases.noteSignIn();
    expect(await meta.get("signInPending")).toBe("1");
    expect(await useCases.openLocal()).toEqual({ status: "needs-server" });
  });
});

describe("confirm (023 FR-002): today's outcomes, and the mark goes once the server answered", () => {
  it("same account: ready, and the next open is local again", async () => {
    const { useCases, meta, gateway } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");
    gateway.state = { status: "authenticated", session: ALICE };

    expect(await useCases.confirm()).toEqual({
      status: "ready",
      userId: ALICE.userId,
      reauthRequired: false,
    });
    expect(await meta.get("signInPending")).toBe("");
    expect(await useCases.openLocal()).toEqual({ status: "local", userId: ALICE.userId });
  });

  it("first sign-in: stores the account and clears the mark", async () => {
    const { useCases, meta, gateway } = setup();
    await meta.set("signInPending", "1");
    gateway.state = { status: "authenticated", session: BOB };

    expect(await useCases.confirm()).toEqual({
      status: "ready",
      userId: BOB.userId,
      reauthRequired: false,
    });
    expect(await meta.get("userId")).toBe(BOB.userId);
    expect(await meta.get("signInPending")).toBe("");
  });

  it("expired (401): ready with the re-auth banner, mark cleared", async () => {
    const { useCases, meta, gateway } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");
    gateway.state = { status: "expired" };

    expect(await useCases.confirm()).toEqual({
      status: "ready",
      userId: ALICE.userId,
      reauthRequired: true,
    });
    expect(await meta.get("signInPending")).toBe("");
  });

  it("no session on a fresh device: sign-in required, mark cleared", async () => {
    const { useCases, meta } = setup();
    await meta.set("signInPending", "1");
    expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: false });
    expect(await meta.get("signInPending")).toBe("");
  });

  it("another account: wipes and restarts; the mark leaves with the wiped database", async () => {
    const { useCases, meta, gateway, localData } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");
    gateway.state = { status: "authenticated", session: BOB };

    expect(await useCases.confirm()).toEqual({ status: "restarting" });
    expect(localData.wipes).toEqual(["reload"]);
    expect(await meta.get("userId")).toBe(ALICE.userId);
  });

  it("unreachable: ready on local data, and the mark stays until a check answers", async () => {
    const { useCases, meta, gateway } = setup();
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");
    gateway.unreachable = true;

    expect(await useCases.confirm()).toEqual({
      status: "ready",
      userId: ALICE.userId,
      reauthRequired: false,
    });
    expect(await meta.get("signInPending")).toBe("1");
  });

  it("offline: ready without asking, and the mark stays", async () => {
    const { useCases, meta, gateway } = setup({ online: false });
    await meta.set("userId", ALICE.userId);
    await meta.set("signInPending", "1");

    expect(await useCases.confirm()).toMatchObject({ status: "ready", userId: ALICE.userId });
    expect(gateway.sessionChecks).toBe(0);
    expect(await meta.get("signInPending")).toBe("1");
  });
});

describe("sign-out during the check (023 FR-003)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pushes nothing before the server confirmed the account", async () => {
    const { useCases, meta, gateway, log } = setup();
    await meta.set("userId", ALICE.userId);
    let answer: (state: SessionState) => void = () => {};
    gateway.pending = new Promise((resolve) => {
      answer = resolve;
    });

    const confirming = useCases.confirm();
    const signingOut = useCases.signOut();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(log).toEqual([]);

    log.push("answer");
    answer({ status: "authenticated", session: ALICE });
    await confirming;
    expect(await signingOut).toEqual({ status: "signed-out" });
    expect(log).toEqual(["answer", "flush", "wipe"]);
  });

  it("never pushes nor ends the session when the check found another account", async () => {
    const { useCases, meta, gateway, log } = setup();
    await meta.set("userId", ALICE.userId);
    let answer: (state: SessionState) => void = () => {};
    gateway.pending = new Promise((resolve) => {
      answer = resolve;
    });

    void useCases.confirm();
    let settled = false;
    void useCases.signOut().finally(() => {
      settled = true;
    });
    answer({ status: "authenticated", session: BOB });
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The device restarts clean; the sign-out has nothing left to do.
    expect(log).toEqual(["wipe"]);
    expect(gateway.signOuts).toBe(0);
    expect(settled).toBe(false);
  });
});
