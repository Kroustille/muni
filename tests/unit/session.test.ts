import { describe, expect, it } from "vitest";

import type { LocalDataRestart, LocalDataWiper } from "@/application/ports/local-data-wiper";
import { createSessionUseCases } from "@/application/session";

import { FakeAuthGateway } from "../helpers/fake-auth-gateway";
import { InMemoryItemRepository } from "../helpers/in-memory-item-repository";

class FakeLocalDataWiper implements LocalDataWiper {
  readonly wipes: LocalDataRestart[] = [];
  async wipeLocalData(then: LocalDataRestart): Promise<void> {
    this.wipes.push(then);
  }
}

function setup({ online = true }: { online?: boolean } = {}) {
  const gateway = new FakeAuthGateway();
  const localData = new FakeLocalDataWiper();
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
  });
  return { gateway, meta: repository.meta, connectivity, localData, useCases };
}

const ALICE = { userId: "user-alice", email: "alice@example.com" };
const BOB = { userId: "user-bob", email: "bob@example.com" };

describe("client session use cases", () => {
  describe("first use (no stored user)", () => {
    it("requires sign-in when online and unauthenticated", async () => {
      const { useCases } = setup();
      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("requires sign-in with a connection when offline", async () => {
      const { useCases, gateway } = setup({ online: false });
      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: true });
      expect(gateway.magicLinkRequests).toEqual([]);
    });

    it("requires sign-in when the server cannot be reached", async () => {
      const { useCases, gateway } = setup();
      gateway.unreachable = true;
      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: true });
    });

    it("requires sign-in when the only session is expired", async () => {
      const { useCases, gateway } = setup();
      gateway.state = { status: "expired" };
      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("opens and stores the userId in meta after a successful sign-in", async () => {
      const { useCases, gateway, meta } = setup();
      gateway.state = { status: "authenticated", session: ALICE };
      expect(await useCases.open()).toEqual({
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
      expect(await useCases.open()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
    });

    it("opens from local data when the server is unreachable although online", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.unreachable = true;
      expect(await useCases.open()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: false,
      });
    });

    it("keeps local data accessible and flags non-blocking re-auth when the session expired", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "expired" };
      expect(await useCases.open()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: true,
      });
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });

    it("flags re-auth when the server no longer knows the session", async () => {
      const { useCases, meta } = setup();
      await meta.set("userId", ALICE.userId);
      expect(await useCases.open()).toEqual({
        status: "ready",
        userId: ALICE.userId,
        reauthRequired: true,
      });
    });

    it("is ready without re-auth when the session is still valid", async () => {
      const { useCases, gateway, meta } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "authenticated", session: ALICE };
      expect(await useCases.open()).toEqual({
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

      expect(await useCases.open()).toEqual({ status: "restarting" });
      expect(localData.wipes).toEqual(["reload"]);
      // Never adopted: Alice's pending edits must not be pushed into Bob's account.
      expect(await meta.get("userId")).not.toBe(BOB.userId);
    });

    it("wipes data left by a sign-out that only forgot the user (blank stored userId)", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", "");
      gateway.state = { status: "authenticated", session: BOB };

      expect(await useCases.open()).toEqual({ status: "restarting" });
      expect(localData.wipes).toEqual(["reload"]);
    });

    it("keeps local data when the same account signs in again", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.state = { status: "authenticated", session: ALICE };

      expect(await useCases.open()).toMatchObject({ status: "ready", userId: ALICE.userId });
      expect(localData.wipes).toEqual([]);
    });

    it("keeps local data on a fresh device", async () => {
      const { useCases, gateway, localData } = setup();
      gateway.state = { status: "authenticated", session: BOB };

      expect(await useCases.open()).toMatchObject({ status: "ready", userId: BOB.userId });
      expect(localData.wipes).toEqual([]);
    });

    it("keeps local data while offline or expired: no other account is known", async () => {
      const offline = setup({ online: false });
      await offline.meta.set("userId", ALICE.userId);
      expect(await offline.useCases.open()).toMatchObject({ status: "ready" });

      const expired = setup();
      await expired.meta.set("userId", ALICE.userId);
      expired.gateway.state = { status: "expired" };
      expect(await expired.useCases.open()).toMatchObject({ status: "ready" });

      expect([...offline.localData.wipes, ...expired.localData.wipes]).toEqual([]);
    });

    it("does not wipe a blank stored userId while signed out", async () => {
      const { useCases, meta, localData } = setup();
      await meta.set("userId", "");

      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: false });
      expect(localData.wipes).toEqual([]);
    });
  });

  describe("sign out", () => {
    it("ends the server session, forgets the user and wipes local data", async () => {
      const { useCases, gateway, meta, localData } = setup();
      gateway.state = { status: "authenticated", session: ALICE };
      await useCases.open();

      await useCases.signOut();

      expect(gateway.signOuts).toBe(1);
      expect(localData.wipes).toEqual(["sign-in"]);
      expect(await meta.get("userId")).toBeFalsy();
      expect(await useCases.open()).toEqual({ status: "sign-in-required", offline: false });
    });

    it("wipes nothing when the server session could not be ended", async () => {
      const { useCases, gateway, meta, localData } = setup();
      await meta.set("userId", ALICE.userId);
      gateway.unreachable = true;

      await expect(useCases.signOut()).rejects.toThrow();
      expect(localData.wipes).toEqual([]);
      expect(await meta.get("userId")).toBe(ALICE.userId);
    });
  });
});
