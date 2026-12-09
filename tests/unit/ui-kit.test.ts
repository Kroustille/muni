import { afterEach, describe, expect, it } from "vitest";

import { buttonClasses, iconButtonClasses } from "@/components/ui/button-styles";
import { chipClasses, filterChipClasses } from "@/components/ui/chip-styles";
import { coverPlaceholderStyle } from "@/components/ui/cover-style";
import { FOCUSABLE_SELECTOR, nextFocusIndex } from "@/components/ui/focus-trap";
import { isTabActive, nextTabIndex } from "@/components/ui/segmented-tabs-logic";
import {
  __resetSheetStackForTests,
  isTopSheet,
  openSheetCount,
  popSheet,
  pushSheet,
} from "@/components/ui/sheet-stack";
import { nextRating, starStates } from "@/components/ui/stars-logic";
import { MOBILE_MEDIA_QUERY, SCANNER_MEDIA_QUERY } from "@/components/use-is-mobile";

describe("Button styles", () => {
  it("uses the aube fill with sur-aube text for primary", () => {
    const cls = buttonClasses({ variant: "primary" });
    expect(cls).toContain("bg-aube");
    expect(cls).toContain("text-sur-aube");
  });

  it("styles secondary, quiet and danger from tokens", () => {
    expect(buttonClasses({ variant: "secondary" })).toMatch(
      /bg-carte.*border-trait|border-trait.*bg-carte/,
    );
    expect(buttonClasses({ variant: "quiet" })).toContain("text-plume");
    expect(buttonClasses({ variant: "danger" })).toContain("bg-danger");
  });

  it("keeps a 44px minimum target at every size", () => {
    for (const size of ["sm", "md", "lg"] as const) {
      expect(buttonClasses({ size })).toMatch(/min-h-1[12]/);
    }
  });

  it("can stretch to full width and append custom classes", () => {
    const cls = buttonClasses({ fullWidth: true, className: "mt-2" });
    expect(cls).toContain("w-full");
    expect(cls.endsWith("mt-2")).toBe(true);
  });

  it("makes icon buttons 44px squares", () => {
    expect(iconButtonClasses({})).toContain("size-11");
  });
});

describe("Chip styles", () => {
  it("fills selected filter chips in plume-pale / plume", () => {
    const on = filterChipClasses(true);
    expect(on).toContain("bg-plume-pale");
    expect(on).toContain("text-plume");
    expect(on).toContain("border-plume");
    expect(filterChipClasses(false)).toContain("border-trait");
    expect(filterChipClasses(false)).toContain("min-h-11");
  });

  it("keeps passive chips small", () => {
    expect(chipClasses()).toContain("rounded-full");
  });
});

describe("Cover placeholder", () => {
  it("fills with the domain colour and picks the title colour per domain", () => {
    expect(coverPlaceholderStyle("book")).toEqual({
      backgroundColor: "var(--livre)",
      color: "var(--sur-domaine)",
    });
    for (const domain of ["movie", "music", "fitness"] as const) {
      expect(coverPlaceholderStyle(domain).color).toBe("var(--sur-domaine)");
    }
    for (const domain of ["recipe", "shopping", "plants", "souvenirs"] as const) {
      expect(coverPlaceholderStyle(domain).color).toBe("var(--sur-aube)");
    }
  });
});

describe("focus trap", () => {
  it("lists the usual focusable elements", () => {
    expect(FOCUSABLE_SELECTOR).toContain("button:not([disabled])");
    expect(FOCUSABLE_SELECTOR).toContain("a[href]");
  });

  it("wraps from the last element to the first and back", () => {
    expect(nextFocusIndex(3, 2, false)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
  });

  it("lets the browser move focus inside the trap", () => {
    expect(nextFocusIndex(3, 1, false)).toBeNull();
    expect(nextFocusIndex(3, 1, true)).toBeNull();
  });

  it("pulls focus back in when it escaped", () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0);
    expect(nextFocusIndex(3, -1, true)).toBe(2);
  });

  it("keeps focus on the panel when nothing is focusable", () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-1);
  });
});

describe("sheet stack", () => {
  afterEach(() => __resetSheetStackForTests());

  it("tracks the top-most sheet so Escape closes one at a time", () => {
    pushSheet("a");
    pushSheet("b");
    expect(isTopSheet("b")).toBe(true);
    expect(isTopSheet("a")).toBe(false);
    popSheet("b");
    expect(isTopSheet("a")).toBe(true);
    expect(openSheetCount()).toBe(1);
  });

  it("removes a sheet closed out of order", () => {
    pushSheet("a");
    pushSheet("b");
    popSheet("a");
    expect(isTopSheet("b")).toBe(true);
    popSheet("b");
    expect(openSheetCount()).toBe(0);
  });
});

describe("segmented tabs", () => {
  it("matches exact tabs only on their own path", () => {
    expect(isTabActive("/souvenirs", "/souvenirs", "exact")).toBe(true);
    expect(isTabActive("/souvenirs/liste", "/souvenirs", "exact")).toBe(false);
  });

  it("matches prefix tabs on nested pages", () => {
    expect(isTabActive("/music-practice/dj-sets/abc", "/music-practice/dj-sets", "prefix")).toBe(
      true,
    );
    expect(isTabActive("/music-practice/dj-setsx", "/music-practice/dj-sets", "prefix")).toBe(
      false,
    );
  });

  it("moves with arrow keys, Home and End, wrapping around", () => {
    expect(nextTabIndex(0, "ArrowRight", 3)).toBe(1);
    expect(nextTabIndex(2, "ArrowRight", 3)).toBe(0);
    expect(nextTabIndex(0, "ArrowLeft", 3)).toBe(2);
    expect(nextTabIndex(1, "Home", 3)).toBe(0);
    expect(nextTabIndex(1, "End", 3)).toBe(2);
    expect(nextTabIndex(1, "Enter", 3)).toBeNull();
  });
});

describe("stars", () => {
  it("fills stars up to the value and presses only the chosen one", () => {
    expect(starStates(3)).toEqual([
      { value: 1, filled: true, pressed: false },
      { value: 2, filled: true, pressed: false },
      { value: 3, filled: true, pressed: true },
      { value: 4, filled: false, pressed: false },
      { value: 5, filled: false, pressed: false },
    ]);
  });

  it("shows five empty stars without a rating", () => {
    expect(starStates(null).every((s) => !s.filled && !s.pressed)).toBe(true);
  });

  it("sets the tapped rating and clears it when the current value is tapped again", () => {
    expect(nextRating(null, 4)).toBe(4);
    expect(nextRating(2, 4)).toBe(4);
    expect(nextRating(4, 4)).toBeNull();
  });
});

describe("mobile breakpoint", () => {
  it("matches the CSS md breakpoint (48rem) and ignores the pointer type", () => {
    expect(MOBILE_MEDIA_QUERY).toBe("(max-width: 47.99rem)");
    expect(MOBILE_MEDIA_QUERY).not.toContain("pointer");
  });

  it("still offers the barcode scanner on touch devices", () => {
    expect(SCANNER_MEDIA_QUERY).toContain(MOBILE_MEDIA_QUERY);
    expect(SCANNER_MEDIA_QUERY).toContain("(pointer: coarse)");
  });
});
