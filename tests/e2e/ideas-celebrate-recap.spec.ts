import { expect, test, type Page } from "@playwright/test";

import { signInReady } from "./ideas-helpers";
import { t } from "./list-helpers";
import { buildItem, parisDateKey, seedLocal, waitForTodayReady } from "./today-helpers";

/**
 * 021 US4 and US5 (SC-009, SC-010): « Idée réalisée : {titre}. » once per idea and session,
 * the réalisation « Première idée réalisée », and the ideas of a month in the fil de vie (027).
 */

test.use({ viewport: { width: 390, height: 844 } });

const ideaRealized = (title: string) => t("celebration.ideaRealized").replace("{title}", title);
const FIRST_IDEA = t("progression.achievement.rule.ideas_realized_one");

/** An idea noted at `createdAt`; realised at `realizedAt` when given. */
function idea(text: string, createdAt: string, realizedAt?: string) {
  return buildItem(
    {
      type: "idea",
      title: text.split("\n")[0]!,
      notes: text,
      status: (realizedAt === undefined ? "open" : "realized") as "open",
      createdAt,
    },
    { title: createdAt, notes: createdAt, status: realizedAt ?? createdAt },
  );
}

/**
 * Records every celebration the toast shows, in order (its sentence). Only the « shown » state
 * counts (a toast fading out, « leaving », is the same celebration ending).
 */
async function recordCelebrations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __celebrations: string[] }).__celebrations = seen;
    let last = "";
    const observer = new MutationObserver(() => {
      const toast = document.querySelector('[data-testid="celebration-toast"]');
      const shown = toast?.getAttribute("data-state") === "shown";
      const text = shown
        ? (toast?.querySelector('[role="status"]')?.textContent?.trim() ?? "")
        : "";
      if (text !== last && text !== "") seen.push(text);
      last = text;
    });
    document.addEventListener("DOMContentLoaded", () =>
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      }),
    );
  });
}

const celebrations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __celebrations: string[] }).__celebrations);

test("réalisée → ouverte → réalisée celebrates once, and earns « Première idée réalisée »", async ({
  page,
}) => {
  // Two undo toasts and three celebrations, one after the other: over 20 s on a quiet machine.
  test.slow();
  await recordCelebrations(page);
  await signInReady(page);
  await waitForTodayReady(page);
  const text = "Repeindre le banc du jardin en bleu\nun bleu passé, comme chez mamie";
  const title = "Repeindre le banc du jardin en bleu";
  const seeded = idea(text, `${parisDateKey(-3)}T10:00:00.000Z`);
  await seedLocal(page, { items: [seeded] });

  await page.goto(`/items/${seeded.id}`);
  await page.getByTestId("idea-realize").click();
  // The status toast comes first; the celebration follows it, then the réalisation.
  const toast = page.locator('[data-testid="celebration-toast"][data-state="shown"]');
  await expect(toast).toContainText(ideaRealized(title), { timeout: 15_000 });

  // Reopen and realise again while it shows: no second « Idée réalisée ». (A toast interrupted
  // in its first second steps aside and comes back whole — 016 queue rule — so let it be seen.)
  await page.waitForTimeout(1_500);
  await page.getByTestId("idea-reopen").click();
  await page.getByTestId("idea-realize").click();
  await expect(page.getByTestId("idea-state")).toContainText(t("status.realized"));

  await expect
    .poll(() => celebrations(page), { timeout: 30_000 })
    .toContain(t("celebration.achievementEarned").replace("{title}", FIRST_IDEA));
  // Past the last undo toast (5 s) and a celebration's 4 s: nothing else comes.
  await page.waitForTimeout(6_000);
  const shown = await celebrations(page);
  expect(shown.filter((sentence) => sentence.startsWith(ideaRealized("").split(" :")[0]!))).toEqual(
    [ideaRealized(title)],
  );

  await page.goto("/progression/realisations");
  await expect(page.getByTestId("achievement-card").filter({ hasText: FIRST_IDEA })).toBeVisible();
});

test("the summary of a month reads « 8 idées notées, 2 réalisées », another « 3 idées notées »", async ({
  page,
}) => {
  await signInReady(page);
  await waitForTodayReady(page);
  const november = (day: number) => `2026-11-${String(day).padStart(2, "0")}T10:00:00.000Z`;
  const garden = idea("Planter un cerisier au fond du jardin", november(3), november(20));
  const pottery = idea("Cours de poterie le samedi", november(4), november(25));
  const items = [
    ...Array.from({ length: 6 }, (_, i) => idea(`Idée de novembre ${i + 1}`, november(i + 5))),
    garden,
    pottery,
    // Noted and realised in October: not November's.
    idea("Une idée d'octobre", "2026-10-02T10:00:00.000Z", "2026-10-20T10:00:00.000Z"),
    { ...idea("Une idée supprimée", november(12)), deletedAt: november(13) },
    ...Array.from({ length: 3 }, (_, i) =>
      idea(`Idée de septembre ${i + 1}`, `2026-09-1${i}T10:00:00.000Z`),
    ),
  ];
  await seedLocal(page, { items });

  // « 8 idées notées, 2 réalisées » in the summary, and a line for each one realised.
  const summary = page.locator('[data-testid="timeline-summary-part"][data-kind="ideas"]');
  const realized = page.locator('[data-testid="timeline-entry"][data-kind="idea_realized"]');
  const inNovember = page
    .locator('[data-testid="timeline-month"][data-month="2026-11"]')
    .locator(realized);
  await page.goto("/souvenirs?period=month&date=2026-11-15");
  await expect(summary).toHaveText("8 idées notées, 2 réalisées");
  await expect(inNovember).toHaveCount(2);
  await expect(inNovember.nth(0)).toContainText("Cours de poterie le samedi");
  await expect(inNovember.nth(1)).toContainText("Planter un cerisier au fond du jardin");
  await expect(inNovember.nth(0).getByTestId("timeline-entry-kind")).toHaveText(
    t("memories.timeline.kind.ideaRealized"),
  );
  await expect(inNovember.nth(0).getByRole("link")).toHaveAttribute("href", `/items/${pottery.id}`);
  await expect(page.getByText(t("recap.empty"))).toHaveCount(0);

  // October's idea comes after November's in the thread, and starts October.
  await page.goto("/souvenirs?period=month&date=2026-10-15");
  await expect(summary).toHaveText("1 idée notée, 1 réalisée");
  await expect(realized).toHaveCount(1);
  await expect(realized).toContainText("Une idée d'octobre");

  await page.goto("/souvenirs?period=month&date=2026-09-15");
  await expect(summary).toHaveText("3 idées notées");
  await expect(realized).toHaveCount(0);

  // A month without ideas says nothing of them.
  await page.goto("/souvenirs?period=month&date=2026-08-15");
  await expect(page.getByTestId("timeline-summary-empty")).toHaveText(t("recap.empty"));
  await expect(summary).toHaveCount(0);

  // The line opens the idea.
  await page.goto("/souvenirs?period=month&date=2026-11-15");
  await inNovember.nth(1).getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/items/${garden.id}$`));
});
