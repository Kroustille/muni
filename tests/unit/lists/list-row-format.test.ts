import { describe, expect, it } from "vitest";

import { formatMonthShortFr } from "@/i18n/format";

describe("formatMonthShortFr (list row meta)", () => {
  it("writes the short month alone in the current year", () => {
    expect(formatMonthShortFr("2026-11-02", "2026-12-09")).toBe("nov.");
    expect(formatMonthShortFr("2026-05", "2026-12-09")).toBe("mai");
  });

  it("adds the year for another year", () => {
    expect(formatMonthShortFr("2025-09-30", "2026-12-09")).toBe("sept. 2025");
  });

  it("leaves invalid input untouched", () => {
    expect(formatMonthShortFr("2026", "2026-12-09")).toBe("2026");
    expect(formatMonthShortFr("2026-13-01", "2026-12-09")).toBe("2026-13-01");
  });
});
