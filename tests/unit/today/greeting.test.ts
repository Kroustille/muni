import { describe, expect, it } from "vitest";

import { greetingFor } from "@/application/today/greeting";

/** Paris is UTC+1 in December (CET) and UTC+2 in July (CEST). */
const at = (iso: string) => Date.parse(iso);

describe("greetingFor (016 US7 scenario 1)", () => {
  it("says « Bonsoir » at 18:30 Europe/Paris", () => {
    expect(greetingFor(at("2026-12-09T17:30:00Z"))).toEqual({
      dateKey: "2026-12-09",
      part: "evening",
    });
  });

  it("says « Bonjour » from 05:00 to 17:59 Paris time", () => {
    expect(greetingFor(at("2026-12-09T04:00:00Z")).part).toBe("morning"); // 05:00
    expect(greetingFor(at("2026-12-09T11:00:00Z")).part).toBe("morning"); // 12:00
    expect(greetingFor(at("2026-12-09T16:59:59Z")).part).toBe("morning"); // 17:59:59
  });

  it("says « Bonsoir » from 18:00 to 04:59 Paris time", () => {
    expect(greetingFor(at("2026-12-09T17:00:00Z")).part).toBe("evening"); // 18:00
    expect(greetingFor(at("2026-12-09T23:30:00Z")).part).toBe("evening"); // 00:30
    expect(greetingFor(at("2026-12-10T03:59:00Z")).part).toBe("evening"); // 04:59
  });

  it("follows summer time", () => {
    expect(greetingFor(at("2026-07-01T03:00:00Z")).part).toBe("morning"); // 05:00 CEST
    expect(greetingFor(at("2026-07-01T15:59:00Z")).part).toBe("morning"); // 17:59 CEST
    expect(greetingFor(at("2026-07-01T16:00:00Z")).part).toBe("evening"); // 18:00 CEST
  });

  it("dates the day on the Paris clock, not the host zone or UTC", () => {
    // 00:30 in Paris on the 10th is still the 9th in UTC.
    expect(greetingFor(at("2026-12-09T23:30:00Z")).dateKey).toBe("2026-12-10");
    expect(greetingFor(at("2026-12-09T22:30:00Z")).dateKey).toBe("2026-12-09");
  });

  it("reads another zone when asked", () => {
    expect(greetingFor(at("2026-12-09T17:30:00Z"), "UTC")).toEqual({
      dateKey: "2026-12-09",
      part: "morning",
    });
  });
});
