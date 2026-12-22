import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

import { buildProgress, buildProject } from "../unit/code-projects/fixtures";
import { buildReadingDay } from "../unit/reading-days/fixtures";
import { finishedBook, idea, openLife, seedLife, signInAt, souvenir } from "./fil-de-vie-helpers";
import { PHONE } from "./ideas-helpers";
import { t } from "./list-helpers";
import { buildItem } from "./today-helpers";

/** 027 US3 (T2730): souvenirs, realised ideas and reading days count, each once. */
test.use({ viewport: PHONE });

/** A Wednesday: its week starts on 14 December. */
const NOW = "2026-12-16T11:00:00.000Z";
const LONG_AGO = "2026-06-10";

const square = (page: Page, day: string) =>
  page.locator(`[data-testid=timeline-square][data-date="${day}"]`);
const day = (page: Page, date: string) =>
  page.locator(`[data-testid=timeline-day][data-date="${date}"]`);
const line = (page: Page, date: string, title: string) =>
  day(page, date).getByTestId("timeline-entry").filter({ hasText: title });
const part = (page: Page, kind: string) =>
  page.locator(`[data-testid=timeline-summary-part][data-kind=${kind}]`);

test("US3-1, US3-2: a week of souvenirs and a realised idea; reopened, the idea leaves", async ({
  page,
}) => {
  await signInAt(page, NOW);
  const bench = idea("Repeindre le banc", LONG_AGO, "2026-12-15");
  await seedLife(page, {
    souvenirs: [
      souvenir("Dîner chez Zoé", "2026-12-15"),
      souvenir("Balade au bord de l'eau", "2026-12-14"),
      souvenir("Premier vin chaud", "2026-12-14"),
    ],
    items: [bench],
  });
  await openLife(page);
  await expect(page.getByTestId("timeline-summary-part")).toHaveText([
    "3 souvenirs",
    "1 idée réalisée",
  ]);
  await expect(square(page, "2026-12-14")).toHaveAttribute("data-count", "2");
  await expect(square(page, "2026-12-15")).toHaveAttribute("data-count", "2");
  const realized = line(page, "2026-12-15", "Repeindre le banc");
  await expect(realized.getByTestId("timeline-entry-kind")).toHaveText(
    t("memories.timeline.kind.ideaRealized"),
  );

  await realized.getByTestId("timeline-entry-link").click();
  await expect(page).toHaveURL(new RegExp(`/items/${bench.id}$`, "u"));
  await page.getByTestId("idea-reopen").click();
  await expect(page.getByTestId("idea-reopen")).toHaveCount(0);
  await openLife(page);
  await expect(page.getByTestId("timeline-summary-part")).toHaveText(["3 souvenirs"]);
  await expect(square(page, "2026-12-15")).toHaveAttribute("data-count", "1");
  await expect(line(page, "2026-12-15", "Repeindre le banc")).toHaveCount(0);
});

test("US3-3: a project's idea counts 1, and 2 with « Avancé aujourd'hui »", async ({ page }) => {
  await signInAt(page, NOW);
  const muni = buildProject({ id: randomUUID(), name: "Muni", createdAt: `${LONG_AGO}T10:00:00Z` });
  const alone = idea("Mode sombre", LONG_AGO, "2026-12-14", muni.id);
  await seedLife(page, {
    codeProjects: [muni],
    codeProgress: [await buildProgress({ projectId: muni.id, progressOn: "2026-12-15" })],
    items: [
      alone,
      idea("Export CSV", LONG_AGO, "2026-12-15", muni.id),
      idea("Repeindre le banc", LONG_AGO, "2026-12-15"),
    ],
  });
  await openLife(page);
  await expect(square(page, "2026-12-14")).toHaveAttribute("data-count", "1");
  // The day recorded, its idea, and the free one.
  await expect(square(page, "2026-12-15")).toHaveAttribute("data-count", "3");
  await expect(part(page, "code")).toHaveText("2 jours de code, 2 idées réalisées");

  const realized = line(page, "2026-12-14", "Mode sombre");
  await expect(realized).toContainText(t("memories.timeline.kind.ideaRealized"));
  await expect(realized).toContainText("Muni");
  await expect(day(page, "2026-12-14").getByTestId("timeline-entry")).toHaveCount(1);
  await expect(realized.getByTestId("timeline-entry-link")).toHaveAttribute(
    "href",
    `/items/${alone.id}`,
  );

  // « Idées » keeps the free one; a project's go with « Code ».
  await page.getByTestId("timeline-filter-ideas").click();
  await expect(page.getByTestId("timeline-entry")).toHaveCount(1);
  await expect(page.getByTestId("timeline-entry")).toContainText("Repeindre le banc");
  await page.getByTestId("timeline-filter-ideas").click();
  await page.getByTestId("timeline-filter-code").click();
  await expect(page.getByTestId("timeline-entry")).toHaveCount(3);
  await expect(page.getByTestId("timeline-entry").filter({ hasText: "banc" })).toHaveCount(0);
});

test("026: read and finished on the same day counts 1, two books read count 2", async ({
  page,
}) => {
  await signInAt(page, NOW);
  const finished = finishedBook("Le Grand Monde", "2026-12-14");
  const [dune, ulysse] = ["Dune", "Ulysse"].map((title) =>
    buildItem({ type: "book", title, status: "reading" }),
  );
  await seedLife(page, {
    items: [finished, dune, ulysse],
    readingDays: await Promise.all([
      buildReadingDay({ bookId: finished.id, readOn: "2026-12-14" }),
      buildReadingDay({ bookId: dune!.id, readOn: "2026-12-15" }),
      buildReadingDay({ bookId: ulysse!.id, readOn: "2026-12-15" }),
    ]),
  });
  await openLife(page);
  await expect(square(page, "2026-12-14")).toHaveAttribute("data-count", "1");
  await expect(square(page, "2026-12-15")).toHaveAttribute("data-count", "2");
  await expect(part(page, "book")).toHaveText("1 livre terminé");
  await expect(part(page, "readingDays")).toHaveText(/jours? de lecture$/u);
});

test("FR-022: a filter saved before 027 with everything on reads as « Tout »", async ({ page }) => {
  await signInAt(page, NOW);
  await seedLife(page, {
    items: [idea("Repeindre le banc", LONG_AGO, "2026-12-15")],
    souvenirs: [souvenir("Dîner chez Zoé", "2026-12-15")],
  });
  await openLife(page);
  // The app saves its own choice first; then the older build's, without `ideas`.
  await page.getByTestId("timeline-filter-souvenirs").click();
  await expect(page.getByTestId("timeline-entry")).toHaveCount(1);
  await page.getByTestId("timeline-filter-all").click();
  await expect
    .poll(() => forgetIdeasInSavedFilter(page), { message: "the saved filter, without `ideas`" })
    .toBe(true);
  await page.reload();
  await expect(page.getByTestId("timeline-entry")).toHaveCount(2);
  await expect(page.getByTestId("timeline-filter-all")).toHaveAttribute("aria-pressed", "true");
});

/** Rewrites the filter saved on this device as an older build would: true once it is done. */
function forgetIdeasInSavedFilter(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      new Promise<boolean>((resolve, reject) => {
        const open = indexedDB.open("muni");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("memoriesPrefs", "readwrite");
          const store = tx.objectStore("memoriesPrefs");
          const read = store.get("timeline_filter");
          let done = false;
          read.onsuccess = () => {
            const saved = read.result as Record<string, unknown> | undefined;
            if (saved?.goals !== true) return;
            delete saved.ideas;
            store.put(saved, "timeline_filter");
            done = true;
          };
          tx.oncomplete = () => {
            db.close();
            resolve(done);
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
}
