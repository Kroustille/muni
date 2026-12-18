import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

import { signIn } from "./list-helpers";
import {
  compositionWire,
  fill,
  parisDay,
  parisInstant,
  pushMusicPractice,
  reloadUntilVisible,
  sessionWire,
  t,
  undoToast,
  waitForLocalStatus,
} from "./composition-helpers";
import { STALE_ISO, buildItem, parisDateKey, seedLocal } from "./today-helpers";

/** 022 US5: a discreet word when a composition rests (SC-005 e2e part, SC-009). */

test.use({ viewport: { width: 390, height: 844 } });

const DAY_MS = 86_400_000;
/** A fake today 30 days back, so that the jump of 7 days stays behind the server clock. */
const TODAY = parisDay(-30);
const before = (days: number) => parisDay(-30 - days);

const card = (page: Page) => page.getByTestId("today-composition-stall");
const cardTitle = (page: Page) => page.getByTestId("today-composition-stall-title");
const cancel = (page: Page) => page.getByRole("button", { name: t("action.cancel"), exact: true });

async function openToday(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator("main[data-today-ready]")).toBeVisible();
}

test("one resting composition, the same all day; « Plus tard », a week of rest, then another", async ({
  page,
}) => {
  const start = parisInstant(TODAY, "09:00");
  await signIn(page);
  await page.clock.install({ time: start });
  await page.goto("/");

  const stampMs = start.getTime() - 90 * DAY_MS;
  const ids = { p: randomUUID(), q: randomUUID(), r: randomUUID(), f: randomUUID() };
  await pushMusicPractice(page, {
    compositions: [
      compositionWire({
        id: ids.p,
        title: "Pente",
        stage: "mixing",
        nextObjective: "caler la basse",
        stampMs,
      }),
      compositionWire({ id: ids.q, title: "Quai", stage: "arrangement", stampMs }),
      compositionWire({ id: ids.r, title: "Ruisseau", stage: "idea", stampMs }),
      compositionWire({
        id: ids.f,
        title: "Falaise",
        stage: "mixing",
        focusPinnedAt: new Date(stampMs).toISOString(),
        stampMs,
      }),
    ],
    compositionSessions: [
      sessionWire({ compositionId: ids.p, date: before(30), stampMs, stage: "mixing" }),
      sessionWire({ compositionId: ids.q, date: before(40), stampMs, stage: "arrangement" }),
      sessionWire({ compositionId: ids.r, date: before(60), stampMs, stage: "idea" }),
      sessionWire({ compositionId: ids.f, date: before(25), stampMs, stage: "mixing" }),
    ],
  });

  // P: closer to release than Q; R is an idea and F is the focus.
  // The sync pulls its groups in parallel: the card can show from the compositions alone, with
  // the creation date, before the sessions land. Wait for the state asserted below.
  const meta = card(page).getByTestId("today-composition-stall-meta");
  const lastSessionWording = fill("today.composition.stall.meta", {
    stage: t("musicPractice.stage.mixing"),
    when: "le ",
  });
  await reloadUntilVisible(page, meta.filter({ hasText: lastSessionWording }));
  await expect(cardTitle(page)).toHaveText("Pente");
  await expect(card(page)).toContainText(t("today.composition.stall.title"));
  // « Mixage · dernière séance le 13 oct. » (the date as formatted elsewhere).
  await expect(meta).toContainText(lastSessionWording);
  await expect(card(page).getByTestId("today-composition-stall-objective")).toHaveText(
    "« caler la basse »",
  );
  await expect(page.getByTestId("today-composition-focus-title")).toHaveText("Falaise");

  // The same card after a reload.
  await openToday(page);
  await expect(cardTitle(page)).toHaveText("Pente");

  // « Plus tard »: gone, and nothing else that day.
  await card(page).getByTestId("today-composition-stall-later").click();
  await expect(undoToast(page)).toContainText(
    fill("today.composition.stall.laterToast", { title: "Pente" }),
  );
  await expect(card(page)).toHaveCount(0);
  await openToday(page);
  await expect(card(page)).toHaveCount(0);

  // A week of rest: no card for six days.
  for (let day = 1; day <= 6; day += 1) {
    await page.clock.setSystemTime(new Date(start.getTime() + day * DAY_MS));
    await openToday(page);
    await expect(card(page), `day +${day}`).toHaveCount(0);
  }

  // The seventh day: another composition, Q.
  await page.clock.setSystemTime(new Date(start.getTime() + 7 * DAY_MS));
  await openToday(page);
  await expect(cardTitle(page)).toHaveText("Quai");

  // « Reprendre »: the page with the start sheet; closed without starting, the card stays.
  await card(page).getByTestId("today-composition-stall-resume").click();
  await expect(page).toHaveURL(new RegExp(`/music-practice/compositions/${ids.q}`));
  await expect(page.getByTestId("session-start-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("session-start-sheet")).toHaveCount(0);
  await openToday(page);
  await expect(cardTitle(page)).toHaveText("Quai");

  // « Mettre en pause »: the card leaves; « Annuler » puts the status back (a status write is
  // activity today, so the card does not come back: contract § Last activity).
  await card(page).getByTestId("today-composition-stall-pause").click();
  await expect(undoToast(page)).toContainText(
    fill("musicPractice.composition.toast.paused", { title: "Quai" }),
  );
  await expect(card(page)).toHaveCount(0);
  await cancel(page).click();
  // Leave only once the undo has landed: a navigation could cut the write short.
  await waitForLocalStatus(page, ids.q, "in_progress");
  await page.goto(`/music-practice/compositions/${ids.q}`);
  await page.getByTestId("composition-menu").click();
  await expect(page.getByTestId("composition-menu-pause")).toBeVisible();
});

test("with the idea, the stall card and a suggestion all available, the suggestion yields (SC-009)", async ({
  page,
}) => {
  await signIn(page);
  await openToday(page);
  const ideaAt = `${parisDateKey(-50)}T10:00:00.000Z`;
  await seedLocal(page, {
    items: [
      buildItem(
        {
          type: "idea",
          title: "Une balade au lac",
          notes: "Une balade au lac",
          status: "open",
          createdAt: ideaAt,
        },
        { title: ideaAt, notes: ideaAt, status: ideaAt },
      ),
      buildItem(
        { type: "book", title: "Livre qui attend", status: "to_read", createdAt: STALE_ISO },
        { status: STALE_ISO },
      ),
    ],
  });
  await openToday(page);
  await expect(page.getByTestId("today-idea-resurfacing")).toBeVisible();
  await expect(page.getByTestId("today-suggestion")).toBeVisible();

  const stampMs = Date.now() - 90 * DAY_MS;
  const id = randomUUID();
  await pushMusicPractice(page, {
    compositions: [compositionWire({ id, title: "Lumière basse", stage: "arrangement", stampMs })],
    compositionSessions: [
      sessionWire({ compositionId: id, date: parisDay(-30), stampMs, stage: "arrangement" }),
    ],
  });
  await reloadUntilVisible(page, card(page));
  await expect(page.getByTestId("today-idea-resurfacing")).toBeVisible();
  await expect(page.getByTestId("today-suggestion")).toHaveCount(0);

  // Answered, the stall card keeps its place for the day: the suggestion still yields.
  await card(page).getByTestId("today-composition-stall-later").click();
  await expect(card(page)).toHaveCount(0);
  await openToday(page);
  await expect(page.getByTestId("today-idea-resurfacing")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTestId("today-suggestion")).toHaveCount(0);
});
