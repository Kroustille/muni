import { expect, type Page } from "@playwright/test";

import { expectTargetsAtLeast44 } from "./a11y-helpers";

/** 028 SC-008, SC-009: what `direct-edit-a11y*.spec.ts` check on every page edited in place. */

/** A text being edited is touched on its whole ground: a line of words is lower than 44 px. */
export const GROUND = ".direct-edit-ground";

export async function expectTargets(page: Page, region?: string): Promise<void> {
  await expectTargetsAtLeast44(page, {
    include: region,
    exclude: [`${GROUND} [data-testid=edit-input]`],
  });
  const heights = await page
    .locator(`${GROUND}:has([data-testid=edit-input])`)
    .evaluateAll((grounds) => grounds.map((ground) => ground.getBoundingClientRect().height));
  for (const height of heights)
    expect(height, "the ground of the open text").toBeGreaterThanOrEqual(43.5);
}

/** What a finger can touch never overlaps its neighbour (FR-033). */
export async function expectApart(page: Page, where: string, region = "main"): Promise<void> {
  const touched = ["[data-testid=edit-read]", GROUND, "button", "a[href]"]
    .map((target) => `${region} ${target}`)
    .join(", ");
  const overlaps = await page.evaluate((selector) => {
    const shown = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 1 && box.height > 1);
    const name = (element: HTMLElement) =>
      `${element.dataset.testid ?? element.tagName} « ${element.textContent?.trim().slice(0, 30)} »`;
    const out: string[] = [];
    for (const [index, a] of shown.entries()) {
      for (const b of shown.slice(index + 1)) {
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
        const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (width > 1 && height > 1) out.push(`${name(a.element)} / ${name(b.element)}`);
      }
    }
    return out;
  }, touched);
  expect.soft(overlaps, `${where}: targets on top of each other`).toEqual([]);
}

/** Root font size, as a phone's large text sets it. Lost at each page load. */
export async function setScreen(page: Page, width: number, percent: number): Promise<void> {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
  await page.evaluate((size) => {
    document.documentElement.style.setProperty("font-size", `${size}%`, "important");
  }, percent);
}

/** A small phone, a phone with large text, and both. */
const SMALL_SCREENS = [
  [320, 100],
  [390, 200],
  [320, 200],
] as const;

/** Runs `check` at each small screen on what is open, then leaves the page at 320 px and 200 %. */
export async function atSmallScreens(
  page: Page,
  where: string,
  check: (where: string) => Promise<void>,
): Promise<void> {
  for (const [width, percent] of SMALL_SCREENS) {
    await setScreen(page, width, percent);
    await check(`${where}, ${width} px and ${percent} % text`);
  }
}

/** No sideways scroll, nothing outside the screen, no words cut by their box. */
export async function expectWhole(page: Page, where: string, region = "main"): Promise<void> {
  const found = await page.evaluate(async (inPage) => {
    // A sheet still sliding in goes past its own dialog.
    await Promise.allSettled(document.getAnimations().map(({ finished }) => finished));
    const root = document.documentElement;
    const out: string[] = [];
    if (root.scrollWidth > root.clientWidth + 1) out.push(`page ${root.scrollWidth} px wide`);
    const regions = [
      inPage,
      "[role=dialog]",
      "dialog[open]",
      "[data-testid=undo-toast]",
      "[data-testid=celebration-toast]",
    ].join(", ");
    for (const region of document.querySelectorAll(regions)) {
      for (const element of [region, ...region.querySelectorAll<HTMLElement>("*")]) {
        if (!element.checkVisibility({ visibilityProperty: true })) continue;
        // Its words would cover its neighbour's.
        if (element.matches("button, a") && element.scrollWidth > element.clientWidth + 1) {
          const { overflowX, display } = getComputedStyle(element);
          if (overflowX === "visible" && display !== "inline")
            out.push(`« ${element.textContent?.trim().slice(0, 30)} » spills over its sides`);
        }
        // A row that scrolls by itself (the picker's filters) shows its end on a swipe.
        if (element.closest(".overflow-x-auto") !== null) continue;
        // A generated cover has its own size: a long title is cut in it, and read beside it.
        if (element.closest("[aria-hidden=true].overflow-hidden") !== null) continue;
        const box = element.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1) continue;
        const style = getComputedStyle(element);
        const name = `${element.tagName.toLowerCase()} « ${element.textContent?.trim().slice(0, 30)} »`;
        if (box.left < -0.5 || box.right > root.clientWidth + 0.5) out.push(`${name} off screen`);
        if (element.closest("svg") !== null) continue;
        // One line of a field shows a long value from its end, and scrolls to the rest.
        if (element.matches("input")) continue;
        const scrolls = style.overflowX === "auto" || style.overflowX === "scroll";
        if (scrolls && element.scrollWidth > element.clientWidth + 1)
          out.push(`${name} scrolls sideways`);
        const clips = (overflow: string) => overflow === "hidden" || overflow === "clip";
        if (clips(style.overflowX) && element.scrollWidth > element.clientWidth + 1)
          out.push(`${name} cut on its side`);
        if (clips(style.overflowY) && element.scrollHeight > element.clientHeight + 1)
          out.push(`${name} cut at its foot`);
      }
    }
    return out;
  }, region);
  expect.soft(found, where).toEqual([]);
}

/** Presses Tab until the focus is on `selector`. */
export async function tabTo(page: Page, selector: string): Promise<void> {
  for (let step = 0; step < 120; step += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((to) => document.activeElement?.matches(to) ?? false, selector)) return;
  }
  throw new Error(`Tab never reaches ${selector}`);
}
/** On a miss, says where the focus is. */
export const expectFocusOn = (page: Page, selector: string) =>
  expect
    .poll(() =>
      page.evaluate((to) => {
        const active = document.activeElement;
        return active?.matches(to) === true ? to : (active?.outerHTML.slice(0, 200) ?? "nowhere");
      }, selector),
    )
    .toBe(selector);

export const button = (name: string) => `[data-field="${name}"] [data-testid=edit-open]`;
export const changeButton = (name: string) => `[data-field="${name}"] [data-testid=edit-change]`;
export const add = (name: string) => `[data-add="${name}"]`;
