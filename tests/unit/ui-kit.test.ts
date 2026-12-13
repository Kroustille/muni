import { afterEach, describe, expect, it } from "vitest";

import {
  QUIET_DELETE_CLASSES,
  buttonClasses,
  iconButtonClasses,
} from "@/components/ui/button-styles";
import { chipClasses, choiceChipClasses, filterChipClasses } from "@/components/ui/chip-styles";
import { coverPlaceholderStyle } from "@/components/ui/cover-style";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { FOCUSABLE_SELECTOR, nextFocusIndex } from "@/components/ui/focus-trap";
import { isTabActive, nextTabIndex, revealScrollLeft } from "@/components/ui/segmented-tabs-logic";
import { releaseVelocity, sheetDragOffset, shouldDismissSheet } from "@/components/ui/sheet-drag";
import {
  __resetSheetStackForTests,
  isTopSheet,
  openSheetCount,
  popSheet,
  pushSheet,
} from "@/components/ui/sheet-stack";
import { nextRating, starKeyValue, starStates } from "@/components/ui/stars-logic";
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
    expect(buttonClasses({ variant: "danger" })).toContain("bg-erreur");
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

  it("fills the chosen choice chip in encre with a carte label, 44px tall", () => {
    const on = choiceChipClasses(true);
    expect(on).toContain("bg-encre");
    expect(on).toContain("text-carte");
    const off = choiceChipClasses(false);
    expect(off).toContain("border-trait");
    expect(off).toContain("bg-carte");
    expect(off).toContain("min-h-11");
    expect(choiceChipClasses(false, "shrink-0").endsWith("shrink-0")).toBe(true);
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

  it("scrolls a too-wide track so the selected segment is whole, centred when it can be", () => {
    // 320 px phone: a 286 px track over 380 px of segments.
    const track = { scrollLeft: 0, width: 286, scrollWidth: 380 };
    // Already whole: no scroll.
    expect(revealScrollLeft(track, { left: 3, width: 90 })).toBeNull();
    // « Réalisations » at 280–377: centred would be 185.5, capped at the end (94).
    expect(revealScrollLeft(track, { left: 280, width: 97 })).toBe(94);
    // On a longer track, a half-hidden segment is centred.
    expect(revealScrollLeft({ ...track, scrollWidth: 600 }, { left: 200, width: 100 })).toBe(107);
    // Scrolled to the end, back to the first: never below 0.
    expect(revealScrollLeft({ ...track, scrollLeft: 94 }, { left: 3, width: 90 })).toBe(0);
  });
});

describe("stars", () => {
  it("fills stars up to the value; only the chosen radio is checked and tabbable", () => {
    expect(starStates(3)).toEqual([
      { value: 1, filled: true, checked: false, tabbable: false },
      { value: 2, filled: true, checked: false, tabbable: false },
      { value: 3, filled: true, checked: true, tabbable: true },
      { value: 4, filled: false, checked: false, tabbable: false },
      { value: 5, filled: false, checked: false, tabbable: false },
    ]);
  });

  it("shows five empty stars without a rating, the first one in the tab order", () => {
    const states = starStates(null);
    expect(states.every((s) => !s.filled && !s.checked)).toBe(true);
    expect(states.map((s) => s.tabbable)).toEqual([true, false, false, false, false]);
  });

  it("moves the radio selection with the arrow keys, Home and End, without wrapping", () => {
    expect(starKeyValue(null, "ArrowRight")).toBe(1);
    expect(starKeyValue(3, "ArrowRight")).toBe(4);
    expect(starKeyValue(3, "ArrowUp")).toBe(4);
    expect(starKeyValue(5, "ArrowRight")).toBe(5);
    expect(starKeyValue(3, "ArrowLeft")).toBe(2);
    expect(starKeyValue(3, "ArrowDown")).toBe(2);
    expect(starKeyValue(1, "ArrowLeft")).toBe(1);
    expect(starKeyValue(null, "ArrowLeft")).toBe(1);
    expect(starKeyValue(2, "Home")).toBe(1);
    expect(starKeyValue(2, "End")).toBe(5);
    expect(starKeyValue(2, "Enter")).toBeNull();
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

describe("sheet drag-to-dismiss (016 T1612)", () => {
  it("follows the finger downwards only", () => {
    expect(sheetDragOffset(40)).toBe(40);
    expect(sheetDragOffset(-30)).toBe(0);
  });

  it("dismisses past 30 % of the panel, capped at 160 px of travel", () => {
    expect(shouldDismissSheet({ dy: 89, height: 300, velocity: 0 })).toBe(false);
    expect(shouldDismissSheet({ dy: 90, height: 300, velocity: 0 })).toBe(true);
    expect(shouldDismissSheet({ dy: 159, height: 800, velocity: 0 })).toBe(false);
    expect(shouldDismissSheet({ dy: 160, height: 800, velocity: 0 })).toBe(true);
  });

  it("dismisses on a quick flick down, never on a tap or an upward flick", () => {
    expect(shouldDismissSheet({ dy: 30, height: 800, velocity: 0.6 })).toBe(true);
    expect(shouldDismissSheet({ dy: 10, height: 800, velocity: 2 })).toBe(false);
    expect(shouldDismissSheet({ dy: -40, height: 800, velocity: -1 })).toBe(false);
    expect(shouldDismissSheet({ dy: 30, height: 800, velocity: 0.4 })).toBe(false);
  });

  it("measures the release speed over the last samples", () => {
    expect(
      releaseVelocity([
        { y: 0, time: 0 },
        { y: 20, time: 40 },
        { y: 60, time: 80 },
      ]),
    ).toBeCloseTo(0.75);
    // A slow start does not hide a fast release.
    expect(
      releaseVelocity([
        { y: 0, time: 0 },
        { y: 10, time: 200 },
        { y: 60, time: 250 },
      ]),
    ).toBeCloseTo(1);
    expect(releaseVelocity([{ y: 10, time: 5 }])).toBe(0);
  });
});

describe("field styles", () => {
  it("draws fields with a controle border (3:1) on carte, 44px tall, 16px text", () => {
    const cls = fieldClasses();
    expect(cls).toContain("border-controle");
    expect(cls).toContain("bg-carte");
    expect(cls).toContain("min-h-11");
    expect(cls).toContain("text-base");
  });

  it("marks an invalid field with a 2px erreur border", () => {
    const cls = fieldClasses({ invalid: true });
    expect(cls).toContain("border-erreur");
    expect(cls).not.toContain("border-controle");
  });

  it("labels fields in sourdine", () => {
    expect(fieldLabelClasses()).toContain("text-sourdine");
  });
});

describe("quiet delete", () => {
  it("is sourdine text with a 44px target, never red (FR-003)", () => {
    expect(QUIET_DELETE_CLASSES).toContain("text-sourdine");
    expect(QUIET_DELETE_CLASSES).toContain("min-h-11");
    expect(QUIET_DELETE_CLASSES).not.toMatch(/erreur|danger|red-/);
  });
});
