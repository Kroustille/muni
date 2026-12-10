import { describe, expect, it } from "vitest";

import { readRecoveryInput } from "@/domain/fitness/field-input";
import { recoveryCheckInSchema } from "@/domain/fitness/workout-log";

describe("readRecoveryInput", () => {
  const recovery = { sleep: 4, energy: 3, soreness: 2, note: "Bien dormi" };

  it("changes one field and keeps the others", () => {
    expect(readRecoveryInput(recovery, "energy", "5")).toEqual({
      ok: true,
      recovery: { ...recovery, energy: 5 },
    });
  });

  it("clears a field when emptied, never writing 0", () => {
    expect(readRecoveryInput(recovery, "energy", "")).toEqual({
      ok: true,
      recovery: { sleep: 4, soreness: 2, note: "Bien dormi" },
    });
    expect(readRecoveryInput(recovery, "energy", "  ")).toEqual({
      ok: true,
      recovery: { sleep: 4, soreness: 2, note: "Bien dormi" },
    });
  });

  it("is null once every field is empty", () => {
    expect(readRecoveryInput({ energy: 3 }, "energy", "")).toEqual({ ok: true, recovery: null });
    expect(readRecoveryInput(null, "energy", "")).toEqual({ ok: true, recovery: null });
  });

  it("starts a check-in from nothing", () => {
    expect(readRecoveryInput(null, "energy", "2")).toEqual({ ok: true, recovery: { energy: 2 } });
  });

  it.each(["0", "6", "3,5", "-1", "abc"])("refuses « %s »", (raw) => {
    expect(readRecoveryInput(recovery, "energy", raw)).toEqual({ ok: false });
  });

  it("only ever writes check-ins the schema accepts", () => {
    for (const raw of ["", "1", "5", "0", "6", "x"]) {
      for (const field of ["sleep", "energy", "soreness"] as const) {
        const read = readRecoveryInput({ note: "n" }, field, raw);
        if (read.ok && read.recovery !== null) {
          expect(recoveryCheckInSchema.safeParse(read.recovery).success).toBe(true);
        }
      }
    }
  });
});
