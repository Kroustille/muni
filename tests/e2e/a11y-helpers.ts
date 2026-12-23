import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** WCAG 2.1 A and AA rules: the level every Muni screen targets. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

type Theme = "light" | "dark";

/**
 * Runs axe on the current page in each theme and fails on any serious or critical violation.
 * Minor and moderate ones are left to review. `include` narrows the scan to one region (a sheet,
 * a card) when the rest of the page is covered by another spec; `exclude` leaves one out.
 */
export async function expectNoSeriousA11yViolations(
  page: Page,
  options: { themes?: readonly Theme[]; include?: string; exclude?: string } = {},
): Promise<void> {
  // A theme switch starts `transition-colors` fades: scanned mid-fade, a dark card can still
  // carry its light background under already-light text. Final colours only.
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  for (const theme of options.themes ?? (["light", "dark"] as const)) {
    await page.emulateMedia({ colorScheme: theme });
    // Legacy mode: the same rules, run in the page. The default one opens a blank page to gather the
    // results of every frame, for 0.5 s a scan, and no screen of Muni has a frame.
    let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS).setLegacyMode();
    if (options.include !== undefined) builder = builder.include(options.include);
    if (options.exclude !== undefined) builder = builder.exclude(options.exclude);
    const { violations } = await builder.analyze();
    const blocking = violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => ({
        rule: violation.id,
        impact: violation.impact,
        targets: violation.nodes.map((node) => node.target.join(" ")),
      }));
    expect(blocking, `axe (${theme}) on ${page.url()}`).toEqual([]);
  }
}

type RegionOptions = {
  /** CSS selector of the region to check (a sheet); the whole page by default. */
  include?: string;
  /** CSS selectors whose controls are left out (another spec covers them). */
  exclude?: readonly string[];
};

/**
 * SC-006: every visible interactive element of the page (or of `include`) offers a target of
 * at least 44×44 px. A control inside a `<label>` counts the label, a stretched link (`::after`
 * absolutely over its row, as in ListRow) counts the row; links inside running text are exempt
 * (WCAG 2.5.8 inline exception); visually hidden controls (1 px) defer to their label.
 */
export async function expectTargetsAtLeast44(
  page: Page,
  options: RegionOptions = {},
): Promise<void> {
  const small = await page.evaluate(
    ({ include, exclude }) => {
      const root = include === null ? document.body : document.querySelector(include);
      if (root === null) return [`nothing matches ${include}`];
      const SELECTOR = [
        "a[href]",
        "button",
        'input:not([type="hidden"])',
        "select",
        "textarea",
        "summary",
        '[role="button"]',
        '[role="link"]',
        '[role="tab"]',
        '[role="radio"]',
        '[role="checkbox"]',
        '[role="switch"]',
        '[role="menuitem"]',
        '[role="option"]',
      ].join(", ");
      const MIN = 43.5; // sub-pixel layout
      const describe = (element: Element, width: number, height: number) => {
        const name =
          element.getAttribute("data-testid") ??
          element.getAttribute("aria-label") ??
          element.textContent?.trim().slice(0, 40) ??
          "";
        return `${element.tagName.toLowerCase()} « ${name} » ${Math.round(width)}×${Math.round(height)}`;
      };
      const out: string[] = [];
      for (const element of root.querySelectorAll(SELECTOR)) {
        if (exclude.some((selector) => element.closest(selector) !== null)) continue;
        if (element.closest('[inert], [aria-hidden="true"]') !== null) continue;
        const style = getComputedStyle(element);
        if (style.visibility === "hidden") continue;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) continue;
        const parent = element.parentElement;
        const inlineInText =
          element.tagName === "A" &&
          style.display === "inline" &&
          parent !== null &&
          (parent.textContent ?? "").trim().length > (element.textContent ?? "").trim().length;
        if (inlineInText) continue;
        const label = element instanceof HTMLInputElement ? element.closest("label") : null;
        const after = getComputedStyle(element, "::after");
        const stretched =
          after.content !== "none" &&
          after.position === "absolute" &&
          element instanceof HTMLElement
            ? element.offsetParent
            : null;
        const box = (label ?? stretched)?.getBoundingClientRect() ?? rect;
        if (box.width < MIN || box.height < MIN) out.push(describe(element, box.width, box.height));
      }
      return out;
    },
    { include: options.include ?? null, exclude: [...(options.exclude ?? [])] },
  );
  expect(small, `targets under 44×44 px on ${page.url()}`).toEqual([]);
}

/**
 * SC-006: walks the page with Tab (up to `maxSteps` stops, until focus leaves the page or comes
 * back to a control already seen) and expects every focused control to be visible and to draw a
 * focus indicator: the global 2 px plume outline on the control, or an outline, ring or border
 * that appears on it or on one of its four nearest ancestors (a row's ring around its stretched
 * link, a field wrapper's `focus-within` border) compared with the page before the walk.
 */
export async function expectVisibleFocus(
  page: Page,
  options: { maxSteps?: number; include?: string } = {},
): Promise<number> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    for (const seen of document.querySelectorAll("[data-focus-seen]")) {
      seen.removeAttribute("data-focus-seen");
    }
    const look = (element: Element) => {
      const style = getComputedStyle(element);
      return [style.outlineStyle, style.outlineWidth, style.boxShadow, style.borderColor].join("|");
    };
    const baseline = new WeakMap<Element, string>();
    for (const element of document.querySelectorAll("*")) baseline.set(element, look(element));
    Object.assign(window, { __focusBaseline: { baseline, look } });
  });
  const missing: string[] = [];
  let visited = 0;
  for (let step = 0; step < (options.maxSteps ?? 60); step += 1) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate((include) => {
      const element = document.activeElement as HTMLElement | null;
      if (element === null || element === document.body) return { done: true } as const;
      // Twice in a row is one field with several stops (a date's day, month, year), not a loop.
      if (element.getAttribute("data-focus-seen") === "last") return { done: false } as const;
      if (element.hasAttribute("data-focus-seen")) return { done: true } as const;
      document.querySelector("[data-focus-seen=last]")?.setAttribute("data-focus-seen", "");
      element.setAttribute("data-focus-seen", "last");
      if (include !== null && element.closest(include) === null) return { done: false } as const;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
      const { baseline, look } = (
        window as unknown as {
          __focusBaseline: { baseline: WeakMap<Element, string>; look: (e: Element) => string };
        }
      ).__focusBaseline;
      let changed = false;
      let node: Element | null = element;
      for (let depth = 0; node !== null && depth < 5; depth += 1, node = node.parentElement) {
        const before = baseline.get(node);
        if (before !== undefined && before !== look(node)) changed = true;
      }
      // A control rendered after the baseline: its own outline or ring is all there is to see.
      const ring = baseline.has(element) ? changed : changed || style.boxShadow !== "none";
      const name =
        element.getAttribute("data-testid") ??
        element.getAttribute("aria-label") ??
        element.textContent?.trim().slice(0, 40) ??
        element.tagName;
      return {
        done: false,
        checked: true,
        name: `${element.tagName.toLowerCase()} « ${name} »`,
        visible: rect.width > 1 && rect.height > 1,
        indicator: outline || ring,
      } as const;
    }, options.include ?? null);
    if (stop.done) break;
    if (!("checked" in stop)) continue;
    visited += 1;
    if (!stop.visible || !stop.indicator) {
      missing.push(
        `${stop.name}${stop.visible ? "" : " (hidden)"}${stop.indicator ? "" : " (no ring)"}`,
      );
    }
  }
  expect(missing, `focus not visible on ${page.url()}`).toEqual([]);
  expect(visited, `Tab reaches no control on ${page.url()}`).toBeGreaterThan(0);
  return visited;
}
