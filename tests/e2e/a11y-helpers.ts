import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** WCAG 2.1 A and AA rules: the level every Muni screen targets. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

type Theme = "light" | "dark";

/**
 * Runs axe on the current page in each theme and fails on any serious or critical violation.
 * Minor and moderate ones are left to review. `include` narrows the scan to one region (a sheet,
 * a card) when the rest of the page is covered by another spec.
 */
export async function expectNoSeriousA11yViolations(
  page: Page,
  options: { themes?: readonly Theme[]; include?: string } = {},
): Promise<void> {
  // A theme switch starts `transition-colors` fades: scanned mid-fade, a dark card can still
  // carry its light background under already-light text. Final colours only.
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  });
  for (const theme of options.themes ?? (["light", "dark"] as const)) {
    await page.emulateMedia({ colorScheme: theme });
    let builder = new AxeBuilder({ page }).withTags(WCAG_TAGS);
    if (options.include !== undefined) builder = builder.include(options.include);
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
