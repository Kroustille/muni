import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { signIn } from "./list-helpers";
import {
  compositionWire,
  fill,
  menuAction,
  openComposition,
  parisDay,
  pushMusicPractice,
  quickAddComposition,
  reloadUntilVisible,
  sessionWire,
  signInToCompositions,
  stageButton,
  t,
} from "./composition-helpers";

/** 022 US6: counted in the fil de vie's summary (SC-010, 027 FR-017) and gently celebrated (SC-011). */

test.use({ viewport: { width: 390, height: 844 } });

const DAY_MS = 86_400_000;
const toast = (page: Page) => page.getByTestId("celebration-toast");

/** Day `n` of the month before the current one (Paris). */
function lastMonth(n: number): string {
  const [year, month] = parisDay(0).split("-").map(Number) as [number, number];
  const previous = month === 1 ? { y: year - 1, m: 12 } : { y: year, m: month - 1 };
  return `${previous.y}-${String(previous.m).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
}

/** Proves nothing shows for a while (a celebration would appear within a few ms). */
async function expectNoCelebrationFor(page: Page, ms = 1_500): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    await expect(toast(page)).toHaveCount(0);
    await page.waitForTimeout(250);
  }
}

test("a month of composition reads its sessions, time per stage, finished and released pieces", async ({
  page,
}) => {
  await signIn(page);
  const stampMs = Date.now() - 70 * DAY_MS;
  const stamp = `${stampMs}-0-e2e-seed`;
  const ids = { nuit: randomUUID(), lumiere: randomUUID(), gone: randomUUID(), old: randomUUID() };
  const finished = (id: string, title: string, day: string, stage: string, released: boolean) => ({
    ...compositionWire({ id, title, stage, stampMs }),
    status: "finished",
    finished_at: day,
    released_on: released ? day : null,
  });
  const session = (
    compositionId: string,
    day: number,
    minutes: number | null,
    stage: string,
    extra: Record<string, unknown> = {},
  ) => ({
    ...sessionWire({ compositionId, date: lastMonth(day), stampMs, stage }),
    duration_minutes: minutes,
    ...extra,
  });
  await pushMusicPractice(page, {
    compositions: [
      finished(ids.nuit, "Nuit claire", lastMonth(20), "released", true),
      finished(ids.lumiere, "Lumière basse", lastMonth(28), "mastering", false),
      {
        ...compositionWire({ id: ids.gone, title: "Supprimée", stage: "mixing", stampMs }),
        deleted_at: new Date(stampMs).toISOString(),
        fields_updated_at: {
          ...(compositionWire({ title: "x", stampMs }).fields_updated_at as object),
          deleted_at: stamp,
        },
      },
      {
        ...compositionWire({ id: ids.old, title: "Vieux carnet", stage: null, stampMs }),
        session_notes: [{ date: lastMonth(3), text: "une boucle de basse" }],
        fields_updated_at: {
          ...(compositionWire({ title: "x", stampMs }).fields_updated_at as object),
          session_notes: stamp,
        },
      },
    ],
    compositionSessions: [
      session(ids.nuit, 2, 90, "development"),
      session(ids.nuit, 4, 100, "development"),
      session(ids.nuit, 6, 120, "arrangement"),
      session(ids.nuit, 8, 120, "arrangement"),
      session(ids.lumiere, 10, 160, "arrangement"),
      session(ids.lumiere, 11, null, "arrangement"),
      session(ids.nuit, 12, 60, "mixing"),
      session(ids.nuit, 14, 60, "mixing"),
      session(ids.lumiere, 16, 60, "mixing"),
      session(ids.lumiere, 18, 90, "mixing"),
      // Not counted: a deleted composition's session, and a session still running.
      session(ids.gone, 9, 45, "mixing"),
      session(ids.lumiere, 27, null, "mixing", {
        started_at: `${lastMonth(27)}T19:00:00.000Z`,
      }),
    ],
  });

  await page.goto(`/souvenirs?period=month&date=${lastMonth(15)}`);
  const summary = page.getByTestId("timeline-composition");
  // Compositions and sessions arrive in two tables: wait for the whole month.
  await reloadUntilVisible(page, summary.filter({ hasText: "11 séances" }));
  const line = summary.locator("summary");
  await expect(line).toHaveText("Composition : 11 séances · 14 h 20");
  // One folded line, which opens on the time per stage and what was finished.
  const stages = summary.getByTestId("timeline-composition-stages");
  await expect(stages).toBeHidden();
  await line.click();
  await expect(stages).toBeVisible();
  await expect(stages.locator("dt")).toHaveText(["Développement", "Arrangement", "Mixage"]);
  await expect(stages.locator("dd")).toHaveText(["3 h 10", "6 h 40", "4 h 30"]);
  await expect(summary.getByTestId("timeline-composition-outcomes")).toHaveText(
    "2 compositions terminées · 1 morceau sorti : Nuit claire",
  );

  // Not « Première séance de composition », the réalisation the first one earned.
  const sessionLines = page
    .locator('[data-testid="timeline-entry"][data-kind="domain"]')
    .filter({ hasText: t("recap.music.line.compositionSession") });
  await expect(sessionLines).toHaveCount(11);
  await expect(sessionLines.filter({ hasText: "Supprimée" })).toHaveCount(0);
  await sessionLines.filter({ hasText: "Nuit claire" }).first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/music-practice/compositions/${ids.nuit}`));
});

test("one toast for a finished composition, « Morceau sorti » once, and the réalisation", async ({
  page,
}) => {
  // Its deliberate waits (two celebrations, then 7.5 s proving no second toast) add up to ~30 s,
  // which the default budget cut short on CI just before the last assertions.
  test.setTimeout(90_000);
  await signInToCompositions(page);
  await quickAddComposition(page, "Lumière basse");
  await openComposition(page, "Lumière basse");

  // « Terminée »: one toast, after the undo toast has gone, then the réalisation's.
  await menuAction(page, "finish");
  await expect(toast(page)).toContainText(
    fill("celebration.compositionFinished", { title: "Lumière basse" }),
    { timeout: 15_000 },
  );
  await expect(toast(page)).toContainText(
    fill("celebration.achievementEarned", { title: "Première composition terminée" }),
    { timeout: 10_000 },
  );
  await expect(toast(page)).toHaveCount(0, { timeout: 10_000 });

  // Reopened and finished again in the same session: no second toast.
  await menuAction(page, "reopen");
  await menuAction(page, "finish");
  await page.waitForTimeout(5_500);
  await expectNoCelebrationFor(page, 2_000);

  // « Sorti » on a composition in progress: only « Morceau sorti ».
  await page.goto("/music-practice/compositions");
  await quickAddComposition(page, "Nuit claire");
  await openComposition(page, "Nuit claire");
  await stageButton(page, "released").click();
  const sheet = page.getByTestId("release-sheet");
  await sheet.getByTestId("release-date").fill(parisDay(0));
  await sheet.getByTestId("release-submit").click();
  await expect(toast(page)).toContainText(
    fill("celebration.compositionReleased", { title: "Nuit claire" }),
    { timeout: 15_000 },
  );
  await expect(toast(page)).not.toContainText(t("celebration.compositionFinished").split(" :")[0]!);

  // Réalisations: « Premier morceau sorti » and « Première composition terminée ».
  await page.goto("/progression/realisations");
  const titles = page.getByTestId("achievement-title");
  await expect(titles.filter({ hasText: "Premier morceau sorti" })).toHaveCount(1);
  await expect(titles.filter({ hasText: "Première composition terminée" })).toHaveCount(1);
});
