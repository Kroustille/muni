import { describe, expect, it, vi } from "vitest";

import type { LeaveOutcome } from "@/application/direct-edit/text-session";
import { createLeaving } from "@/components/direct-edit/leaving";

const saved: LeaveOutcome = { kind: "saved", value: "Léa", undo: [], elsewhere: false };
const tooLong: LeaveOutcome = { kind: "kept", reason: "too_long" };

function setup(outcome: LeaveOutcome) {
  const save = vi.fn(() => Promise.resolve(outcome));
  const left = vi.fn();
  return { save, left, leaving: createLeaving({ save, left }) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 028 T2819: every way out saves, once. */
describe("createLeaving", () => {
  it("saves at once, and folds only when the tap has landed", async () => {
    const { save, left, leaving } = setup(saved);
    let land = () => {};
    const landed = new Promise<void>((resolve) => {
      land = resolve;
    });
    void leaving.leave("elsewhere", landed);
    expect(save).toHaveBeenCalledOnce();
    await settle();
    expect(left).not.toHaveBeenCalled();
    land();
    await settle();
    expect(left).toHaveBeenCalledExactlyOnceWith(saved, "elsewhere");
  });

  it("never saves twice, even when folding takes the focus away", async () => {
    const { save, left, leaving } = setup(saved);
    const first = leaving.leave("key");
    expect(leaving.leave("elsewhere")).toBe(first);
    await settle();
    expect(leaving.over).toBe(true);
    void leaving.leave("elsewhere");
    await settle();
    expect(save).toHaveBeenCalledOnce();
    expect(left).toHaveBeenCalledOnce();
  });

  it("saves again once opened again", async () => {
    const { save, leaving } = setup(saved);
    await leaving.leave("key");
    await settle();
    leaving.opened();
    expect(leaving.over).toBe(false);
    void leaving.leave("key");
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("tries again after the words were kept in the field", async () => {
    const { save, left, leaving } = setup(tooLong);
    void leaving.leave("elsewhere");
    await settle();
    expect(leaving.over).toBe(false);
    void leaving.leave("elsewhere");
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(left).toHaveBeenCalledTimes(2);
  });
});
