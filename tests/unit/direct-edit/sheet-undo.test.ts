import { describe, expect, it, vi } from "vitest";

import type { UndoPlan } from "@/application/direct-edit/types";
import { createSheetUndo } from "@/components/direct-edit/sheet-undo";

/** 028 FR-015: one toast for all that an opening of a sheet changed. */
const plan = (values: Record<string, unknown>): UndoPlan => [
  { kind: "fields", owner: { kind: "composition_session", id: "s1" }, values },
];

function opened(stored: () => Promise<object | undefined>) {
  const show = vi.fn<(undo: UndoPlan, message: string) => void>();
  return { show, undo: createSheetUndo({ show, stored, message: "Séance modifiée" }) };
}

describe("a sheet's toast", () => {
  it("puts back the first values, and leaves out what was refused or written nothing", async () => {
    const { show, undo } = opened(async () => ({ note: "c", stage: "mixing" }));
    undo.add(Promise.resolve(plan({ note: "a" })));
    undo.add(Promise.reject(new Error("refused")));
    undo.add(Promise.resolve(null));
    undo.add(Promise.resolve(plan({ note: "b", stage: null })));
    await undo.closed();
    expect(show).toHaveBeenCalledExactlyOnceWith(
      plan({ note: "a", stage: null }),
      "Séance modifiée",
    );
    await undo.closed();
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("says nothing when the thing is as it was, whatever its values are made of", async () => {
    const days = { lastWorkedAt: "2026-12-08", startedAt: null };
    const { show, undo } = opened(async () => ({ note: "a", compositionDays: { ...days } }));
    undo.add(Promise.resolve(plan({ note: "a", compositionDays: days })));
    await undo.closed();
    expect(show).not.toHaveBeenCalled();
  });

  it("says nothing once the thing was deleted from the sheet", async () => {
    const { show, undo } = opened(async () => undefined);
    undo.add(Promise.resolve(plan({ note: "a" })));
    await undo.settled();
    undo.forget();
    await undo.closed();
    expect(show).not.toHaveBeenCalled();
  });
});
