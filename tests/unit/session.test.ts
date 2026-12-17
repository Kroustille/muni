import { afterEach, describe, expect, it, vi } from "vitest";

import type { LocalDataRestart, LocalDataWiper } from "@/application/ports/local-data-wiper";
import type { PendingWriteCounter, SyncFlusher } from "@/application/ports/pending-writes";
import { createSessionUseCases, SIGN_OUT_FLUSH_TIMEOUT_MS } from "@/application/session";

import { FakeAuthGateway } from "../helpers/fake-auth-gateway";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

class FakeLocalDataWiper implements LocalDataWiper {
  readonly wipes: LocalDataRestart[] = [];
  constructor(private readonly log: string[]) {}
  async wipeLocalData(then: LocalDataRestart): Promise<void> {
    this.log.push("wipe");
    this.wipes.push(then);
  }
}

class FakePendingWrites implements PendingWriteCounter {
  pending = 0;
  constructor(private readonly log: string[]) {}
  async countPendingWrites(): Promise<number> {
    this.log.push("count");
    return this.pending;
  }
}

/** One sync run: pushes everything (a reachable server), fails, or never answers. */
class FakeSync implements SyncFlusher {
  outcome: "push" | "fail" | "hang" = "push";
  flushes = 0;
  constructor(
    private readonly writes: FakePendingWrites,
    private readonly log: string[],
  ) {}
  async flushPendingWrites(): Promise<void> {
    this.log.push("flush");
    this.flushes += 1;
    if (this.outcome === "fail") throw new Error("sync failed");
    if (this.outcome === "hang") return new Promise(() => {});
    this.writes.pending = 0;
  }
}

function setup({ online = true }: { online?: boolean } = {}) {
  const log: string[] = [];
  const gateway = new FakeAuthGateway();
  const endServerSession = gateway.signOut.bind(gateway);
  gateway.signOut = async () => {
    log.push("server-sign-out");
    await endServerSession();
  };
  const localData = new FakeLocalDataWiper(log);
  const pendingWrites = new FakePendingWrites(log);
  const sync = new FakeSync(pendingWrites, log);
  const repository = new InMemoryItemRepository();
  const connectivity = {
    online,
    isOnline() {
      return this.online;
    },
    onChange: () => () => {},
  };
  const useCases = createSessionUseCases({
    gateway,
    meta: repository.meta,
    connectivity,
    localData,
    pendingWrites,
    sync,
  });
  return {
    gateway,
    meta: repository.meta,
    connectivity,
    localData,
    pendingWrites,
    sync,
    log,
    useCases,
  };
}

const ALICE = { userId: "user-alice", email: "alice@example.com" };
const BOB = { userId: "user-bob", email: "bob@example.com" };

describe("client session use cases", () => {
  describe("first use (no stored user)", () => {
    it("requires sign-in when online and unauthenticated", async () => {
      const { useCases } = setup();
      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("requires sign-in with a connection when offline", async () => {
      const { useCases, gateway } = setup({ online: false });
      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: true });
      expect(gateway.magicLinkRequests).toEqual([]);
    });

    it("requires sign-in when the server cannot be reached", async () => {
      const { useCases, gateway } = setup();
      gateway.unreachable = true;
      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: true });
    });

    it("requires sign-in when the only session is expired", async () => {
      const { useCases, gateway } = setup();
      gateway.state = { status: "expired" };
      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("opens and stores the userId in meta after a successful sign-in", async () => {
      const { useCases, gateway, meta } = setup();
      gateway.state = { status: "authenticated", session: ALICE };
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });
  });

  describe("signed-in user", () => {
    it("opens offline from local data without asking the server", async () => {
      const { useCases, gateway, meta, connectivity } = setup();
      await meta.set("userId", ALICE.userId);
      connectivity.online = false;
      gateway.unreachable = true;
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
    });

    it("opens from local data when the server is unreachable although online", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.unreachable = true;
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
    });

    it("keeps local data accessible and flags non-blocking re-auth when the session expired", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "expired" };
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: true,
      });
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });

    it("flags re-auth when the server no longer knows the session", async () => {
      const { useCases, meta } = setup();
      await meta.set("userId", ALICE.userId);
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: true,
      });
    });

    it("is ready without re-auth when the session is still valid", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "authenticated", session: ALICE };
      expect(await useCases.confirm()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
    });
  });

  describe("another account on this device", () => {
    it("wipes local data and restarts when the server session belongs to someone else", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "authenticated", session: BOB };

      expect(await useCases.confirm()).toEqual({ status: "restarting" });
      expect(localData.wipes).toEqual(["reload"]);
      // Never adopted: Alice's pending edits must not be pushed into Bob's account.
      expect(await meta.get("userId")).not.toBe(BOB.userId);
    });

    it("wipes data left by a sign-out that only forgot the user (blank stored userId)", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", "");
      gateway.state = { status: "authenticated", session: BOB };

      expect(await useCases.confirm()).toEqual({ status: "restarting" });
      expect(localData.wipes).toEqual(["reload"]);
    });

    it("keeps local data when the same account signs in again", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "authenticated", session: ALICE };

      expect(await useCases.confirm()).toMatchObject({ status: "ready", userId: ALICE.userId });
      expect(localData.wipes).toEqual([]);
    });

    it("keeps local data on a fresh device", async () => {
      const { useCases, gateway, localData } = setup();
      gateway.state = { status: "authenticated", session: BOB };

      expect(await useCases.confirm()).toMatchObject({ status: "ready", userId: BOB.userId });
      expect(localData.wipes).toEqual([]);
    });

    it("keeps local data while offline or expired: no other account is known", async () => {
      const offline = setup({ online: false });
      await offline.meta.set("userId", ALICE.userId);
      expect(await offline.useCases.confirm()).toMatchObject({ status: "ready" });

      const expired = setup();
      await expired.meta.set("userId", ALICE.userId);
      expired.gateway.state = { status: "expired" };
      expect(await expired.useCases.confirm()).toMatchObject({ status: "ready" });

      expect([...offline.localData.wipes, ...expired.localData.wipes]).toEqual([]);
    });

    it("does not wipe a blank stored userId while signed out", async () => {
      const { useCases, meta, localData } = setup();
      await meta.set("userId", "");

      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: false });
      expect(localData.wipes).toEqual([]);
    });
  });

  describe("sign out", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("ends the server session, forgets the user and wipes local data", async () => {
      const { useCases, gateway, meta, localData } = setup();
      gateway.state = { status: "authenticated", session: ALICE };
      await useCases.confirm();

      expect(await useCases.signOut()).toEqual({ status: "signed-out" });

      expect(gateway.signOuts).toBe(1);
      expect(localData.wipes).toEqual(["sign-in"]);
      expect(await meta.get("userId")).toBeFalsy();
      expect(await useCases.confirm()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("pushes the pending writes first, then counts, then ends the session and wipes", async () => {
      const { useCases, meta, pendingWrites, log } = setup();
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 2;

      expect(await useCases.signOut()).toEqual({ status: "signed-out" });
      expect(log).toEqual(["flush", "count", "server-sign-out", "wipe"]);
    });

    it("keeps the session and the data when writes are still pending after the push", async () => {
      const { useCases, gateway, meta, localData, pendingWrites, sync } = setup();
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 3;
      sync.outcome = "fail";

      expect(await useCases.signOut()).toEqual({ status: "unsynced", pending: 3 });
      expect(sync.flushes).toBe(1);
      expect(gateway.signOuts).toBe(0);
      expect(localData.wipes).toEqual([]);
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });

    it("stops waiting for the push after the timeout and reports what is still pending", async () => {
      vi.useFakeTimers();
      const { useCases, meta, gateway, localData, pendingWrites, sync } = setup();
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 1;
      sync.outcome = "hang";

      let settled = false;
      const result = useCases.signOut().finally(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(SIGN_OUT_FLUSH_TIMEOUT_MS - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(await result).toEqual({ status: "unsynced", pending: 1 });
      expect(gateway.signOuts).toBe(0);
      expect(localData.wipes).toEqual([]);
    });

    it("waits about ten seconds for the push", () => {
      expect(SIGN_OUT_FLUSH_TIMEOUT_MS).toBe(10_000);
    });

    it("signs out without another push once the person accepts losing the pending writes", async () => {
      const { useCases, meta, gateway, localData, pendingWrites, sync } = setup();
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 2;
      sync.outcome = "fail";

      expect(await useCases.signOut({ discardUnsynced: true })).toEqual({ status: "signed-out" });
      expect(sync.flushes).toBe(0);
      expect(gateway.signOuts).toBe(1);
      expect(localData.wipes).toEqual(["sign-in"]);
    });

    it("offline, neither pushes nor calls the server, and reports the pending writes", async () => {
      const { useCases, meta, gateway, localData, pendingWrites, sync } = setup({ online: false });
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 1;

      expect(await useCases.signOut()).toEqual({ status: "offline", pending: 1 });
      expect(sync.flushes).toBe(0);
      expect(gateway.signOuts).toBe(0);
      expect(localData.wipes).toEqual([]);
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });

    it("offline, keeps everything even when the person accepted the loss", async () => {
      const { useCases, meta, localData, pendingWrites } = setup({ online: false });
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 2;

      expect(await useCases.signOut({ discardUnsynced: true })).toEqual({
        status: "offline",
        pending: 2,
      });
      expect(localData.wipes).toEqual([]);
    });

    it("wipes nothing when the server session could not be ended", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.unreachable = true;

      expect(await useCases.signOut()).toEqual({ status: "offline", pending: 0 });
      expect(localData.wipes).toEqual([]);
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });

    it("reports the writes left when the server is unreachable after the person accepted the loss", async () => {
      const { useCases, gateway, meta, localData, pendingWrites, sync } = setup();
      await meta.set("userId", ALICE.userId);
      pendingWrites.pending = 2;
      sync.outcome = "fail";
      gateway.unreachable = true;

      expect(await useCases.signOut({ discardUnsynced: true })).toEqual({
        status: "offline",
        pending: 2,
      });
      expect(localData.wipes).toEqual([]);
    });
  });
});
