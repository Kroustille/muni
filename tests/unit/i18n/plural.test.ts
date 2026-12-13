import { describe, expect, it } from "vitest";

import fr from "@/i18n/fr.json";
import { t, tPlural } from "@/i18n";

const catalog: Record<string, string> = fr;

describe("t(key, vars) interpolation (016 R11)", () => {
  it("fills every {name} placeholder of the message", () => {
    expect(t("nav.backTo", { destination: "Livres" })).toBe(
      catalog["nav.backTo"]!.replaceAll("{destination}", "Livres"),
    );
  });

  it("accepts numbers and fills a placeholder that appears twice", () => {
    expect(t("library.status.combined", { total: 14, detail: "x" })).toBe("14 · x");
  });

  it("leaves the message untouched without vars, and unknown placeholders visible", () => {
    expect(t("nav.backTo")).toBe(catalog["nav.backTo"]);
    expect(t("nav.backTo", { other: "Livres" })).toBe(catalog["nav.backTo"]);
  });

  it("never reads replacement patterns in values", () => {
    expect(t("nav.backTo", { destination: "$& $1 $$" })).toContain("$& $1 $$");
  });
});

describe("tPlural(base, count, vars)", () => {
  it("treats 0 and 1 as singular", () => {
    expect(tPlural("library.count.books", 0)).toBe("0 livre");
    expect(tPlural("library.count.books", 1)).toBe("1 livre");
    expect(tPlural("library.count.books", 2)).toBe("2 livres");
  });

  it("fills extra vars next to {count}", () => {
    expect(tPlural("movies.insights.finishedInYear", 4, { year: 2026 })).toBe("4 vus en 2026");
  });
});

describe("plural keys", () => {
  it("never miss their _one or _other form", () => {
    const missing = Object.keys(catalog).flatMap((key) => {
      const match = /^(.*)_(one|other)$/.exec(key);
      if (match === null) return [];
      const sibling = `${match[1]}_${match[2] === "one" ? "other" : "one"}`;
      return sibling in catalog ? [] : [sibling];
    });
    expect(missing).toEqual([]);
  });
});
