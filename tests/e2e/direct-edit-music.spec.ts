import { expect, test, type Page } from "@playwright/test";

import type { Item } from "../../src/domain/item";
import { expectNoSeriousA11yViolations, expectVisibleFocus } from "./a11y-helpers";
import { PHONE, signInReady, t } from "./code-projects-helpers";
import {
  add,
  button,
  expectApart,
  expectFocusOn,
  expectTargets,
  expectWhole,
  setScreen,
  tabTo,
} from "./direct-edit-a11y-checks";
import {
  fieldBox,
  fieldNames,
  leaveField,
  openField,
  outboxIds,
  seedBareArtist,
  seedBareTrack,
  seedFullArtist,
  seedFullTrack,
  seedPerson,
  storedRow,
  typeInField,
} from "./direct-edit-helpers";
import {
  completeQuickAdd,
  expectItemFields,
  fillQuickAdd,
  locators,
  quickAdd,
  quickAddAddButton,
  setItemFields,
} from "./list-helpers";

/**
 * 028 stage 3 (T2870, T2874): an artist and a track are changed where they are read, on their page
 * and in the split panel. What is cleared is null, on the device and on the server, and « Annuler »
 * brings it back; an address that isn't one says so.
 */

const read = (page: Page, field: string) => fieldBox(page, field).getByTestId("edit-read");
const input = (page: Page) => page.getByTestId("edit-input");
const message = (page: Page) => page.getByTestId("edit-message");
const toast = (page: Page) => page.getByTestId("undo-toast");
const undo = (page: Page) => page.getByTestId("undo-toast-action");
const more = (page: Page) => page.getByTestId("edit-add-more");
const opens = (page: Page, service: "Spotify" | "SoundCloud") =>
  page.getByRole("button", { name: t(`music.external.open${service}`), exact: true });

const stored = async (page: Page, id: string) => (await storedRow<Item>(page, "items", id))!;
const values = async (page: Page, id: string) => {
  const { fieldsUpdatedAt: _stamps, ...rest } = await stored(page, id);
  return rest;
};

async function openMusic(page: Page, item: Item): Promise<void> {
  await page.goto(`/items/${item.id}`);
  await expect(page.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(item.title);
  await expect(page.getByTestId("detail-linked")).toBeVisible();
}

async function undoing(page: Page, said: string): Promise<void> {
  await expect(toast(page)).toContainText(said);
  await undo(page).click();
  await expect(undo(page)).toHaveCount(0);
}

/**
 * The generated cover, white on `musique` (4.2:1): decorative and hidden, its title is read beside
 * it (design spec § 3.4).
 */
const COVER = "[aria-hidden=true].overflow-hidden";

const EMPTIED = [
  { field: "notes", key: "notes", said: "edit.removed.notes" },
  { field: "album", key: "album", said: "edit.removed.album" },
  { field: "year", key: "releaseYear", said: "edit.removed.year" },
  { field: "spotify", key: "spotifyUrl", said: "edit.removed.link" },
  { field: "soundcloud", key: "soundcloudUrl", said: "edit.removed.link" },
] as const;

const LONG_WORDS = {
  title: "Anticonstitutionnellement vôtre, ou l'extraordinaire bibliothécaire de Châteauneuf",
  artist: "Marie-Emmanuelle Vandenbrouck-Châteaubriand",
  album: "Les Chroniques extraordinaires",
};

// Each test has its own account, and the whole file would last long in one worker.
test.describe.configure({ mode: "parallel" });

test.describe("on a phone", () => {
  test.use(PHONE);

  for (const kind of ["artist", "track"] as const) {
    test(`an ${kind}: each field emptied, offline, then brought back by « Annuler »`, async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const item =
        kind === "track" ? (await seedFullTrack(page)).track : (await seedFullArtist(page)).artist;
      await openMusic(page, item);
      await page.context().setOffline(true);
      const before = await values(page, item.id);

      for (const { field, key, said } of EMPTIED) {
        if (kind === "artist" && ["album", "year"].includes(field)) continue;
        await test.step(field, async () => {
          await typeInField(page, field, "");
          await leaveField(page, "tap");
          await expect(toast(page)).toContainText(t(said));
          await expect(fieldBox(page, field)).toHaveCount(0);
          expect(await values(page, item.id)).toEqual({ ...before, [key]: null });
          await undoing(page, t(said));
          await expect(fieldBox(page, field)).toHaveCount(1);
          expect(await values(page, item.id)).toEqual(before);
        });
      }

      // The star it has, tapped again.
      await page.locator("[data-field=stars] [aria-checked=true]").tap();
      await expect(toast(page)).toContainText(t("edit.removed.stars"));
      expect(await values(page, item.id)).toEqual({ ...before, rating: null });
      await undoing(page, t("edit.removed.stars"));
      expect(await values(page, item.id)).toEqual(before);

      await openField(page, "recommendedBy");
      await page.getByTestId("person-sheet-remove").tap();
      await undoing(page, t("edit.removed.recommendedBy"));
      await expect(fieldBox(page, "recommendedBy")).toContainText("Camille");
      expect(await values(page, item.id)).toEqual(before);
    });
  }

  test("what was cleared is cleared on the server too, and on another device", async ({
    page,
    browser,
  }) => {
    await signInReady(page);
    const track = await seedBareTrack(page);
    await openMusic(page, track);
    await setItemFields(page, {
      notes: "Dans la voiture.",
      album: "OutRun",
      year: "2013",
      spotify: "https://open.spotify.com/track/1",
    });
    const onServer = async () => {
      const response = await page.request.get("/api/sync/pull?limit=500");
      const { items } = (await response.json()) as { items: Record<string, unknown>[] };
      const row = items.find(({ id }) => id === track.id);
      return [row?.notes, row?.album, row?.release_year, row?.spotify_url];
    };
    await expect
      .poll(onServer)
      .toEqual(["Dans la voiture.", "OutRun", 2013, "https://open.spotify.com/track/1"]);

    await setItemFields(page, { notes: "", album: "", year: "", spotify: "" });
    await expect.poll(onServer).toEqual([null, null, null, null]);

    const other = await browser.newContext({ storageState: await page.context().storageState() });
    const second = await other.newPage();
    await second.goto("/music/tracks");
    await expect(locators.itemLink(second, track.title)).toBeVisible({ timeout: 15_000 });
    await openMusic(second, track);
    await expectItemFields(second, { notes: "", album: "", year: "", spotify: "" });
    await other.close();
  });

  test("a bare track, offline: its « + », filled one after the other, kept after a reload", async ({
    page,
  }) => {
    await signInReady(page);
    await seedPerson(page, "Léa");
    const track = await seedBareTrack(page);
    await openMusic(page, track);
    await page.context().setOffline(true);
    await expect(page.getByTestId("edit-settings")).toHaveCount(0);
    expect((await fieldNames(page)).adds).toEqual(["notes", "recommendedBy", "album", "year"]);

    const filled = {
      artist: "Kavinsky et Lovefoxxx",
      album: "OutRun",
      year: "2013",
      notes: "La nuit, sur le périphérique.",
      recommendedBy: "Léa",
      spotify: "https://open.spotify.com/track/1",
      soundcloud: "https://soundcloud.com/kavinsky/nightcall",
      status: "listened",
    } as const;
    await setItemFields(page, filled);
    await page.reload();
    await expectItemFields(page, filled);
    await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
    // Its album and its year are read once, in « Rangement ».
    await expect(page.getByTestId("detail-information")).toHaveCount(0);
    await expect(page.getByTestId("detail-stars")).toBeVisible();
  });

  test("« Ouvrir » opens the service and edits nothing; « Changer » opens nothing", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const opened: string[] = [];
      Object.assign(window, { __opened: opened });
      window.open = (url) => {
        opened.push(String(url));
        return null;
      };
    });
    const opened = () =>
      page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
    await signInReady(page);
    const { artist } = await seedFullArtist(page);
    await openMusic(page, artist);

    await opens(page, "Spotify").tap();
    await opens(page, "SoundCloud").tap();
    expect(await opened()).toEqual([artist.spotifyUrl, artist.soundcloudUrl]);
    await expect(input(page)).toHaveCount(0);

    await openField(page, "spotify");
    await expect(input(page)).toHaveValue(artist.spotifyUrl!);
    await leaveField(page, "escape");
    await expect(input(page)).toHaveCount(0);
    expect(await opened()).toHaveLength(2);
    // Left as it was: nothing written.
    await expect(toast(page)).toHaveCount(0);
    expect(await outboxIds(page, "outbox")).toEqual([]);
  });

  test("a link or a year that can't be one says so; nothing is written", async ({ page }) => {
    await signInReady(page);
    const { track } = await seedFullTrack(page);
    await openMusic(page, track);
    const before = await values(page, track.id);

    // The field stays open with what was typed.
    await typeInField(page, "spotify", "open.spotify.com/track/2");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveText(t("edit.link.invalid"));
    await expect(input(page)).toHaveValue("open.spotify.com/track/2");
    await input(page).fill("https://open.spotify.com/track/2");
    await leaveField(page, "enter");
    await expect(message(page)).toHaveCount(0);
    await undoing(page, t("edit.saved.link"));

    await typeInField(page, "soundcloud", "soundcloud");
    await leaveField(page, "enter");
    await page.getByTestId("edit-revert").tap();
    await expect(input(page)).toHaveValue(track.soundcloudUrl!);
    await leaveField(page, "escape");

    // The old year is back, with why.
    await typeInField(page, "year", "20001");
    await leaveField(page, "enter");
    await expect(message(page)).toContainText(
      t("edit.year.invalid").replace("{min}", "1000").replace("{max}", "2100"),
    );
    await expect(read(page, "year")).toHaveText("2001");
    expect(await values(page, track.id)).toEqual(before);
  });

  test("a name, a title and an artist are never empty", async ({ page }) => {
    await signInReady(page);
    const { artist } = await seedFullArtist(page);
    const { track } = await seedFullTrack(page);
    const refuses = async (field: string, why: string, text: string) => {
      await typeInField(page, field, "  ");
      await leaveField(page, "enter");
      await expect(fieldBox(page, field).getByTestId("edit-message")).toHaveText(why);
      await expect(read(page, field)).toHaveText(text);
    };
    await openMusic(page, artist);
    await refuses("title", t("edit.artistName.blank"), artist.title);
    await openMusic(page, track);
    await refuses("title", t("edit.titleBack"), track.title);
    await refuses("artist", t("edit.artist.blank"), track.artist!);
    expect(await outboxIds(page, "outbox")).toEqual([]);
  });

  test("« Compléter » opens the page of a track just added", async ({ page }) => {
    await signInReady(page);
    await page.goto("/music/artists");
    await locators.quickAddButton(page).click();
    await expect(quickAdd.sheet(page)).toBeVisible();
    await fillQuickAdd(page, "Air");
    const row = quickAdd.manualRow(page, "music_artist");
    await quickAddAddButton(row).click();
    await expect(row).toHaveAttribute("data-state", "added");
    await completeQuickAdd(page, row);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Air");
    expect((await fieldNames(page)).adds).toEqual([
      "notes",
      "recommendedBy",
      "spotify",
      "soundcloud",
    ]);
  });

  test("axe in light and dark, and 44 px targets, read and edited", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const check = async (where: string) => {
      await test.step(where, async () => {
        await expectNoSeriousA11yViolations(page, { exclude: COVER });
        await expectTargets(page);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      });
    };
    await openMusic(page, await seedBareTrack(page));
    await more(page).tap();
    await check("bare track, « Autres… » unfolded");
    await openField(page, "year");
    await check("an empty year open");
    await openMusic(page, (await seedFullArtist(page)).artist);
    await check("artist");
    const { track } = await seedFullTrack(page);
    await openMusic(page, track);
    await check("track");
    for (const field of ["artist", "album", "year", "spotify"]) {
      await openField(page, field);
      await check(`${field} open`);
      await leaveField(page, "escape");
      await expect(input(page)).toHaveCount(0);
    }
    await typeInField(page, "soundcloud", "rien");
    await leaveField(page, "enter");
    await expect(message(page)).toBeVisible();
    await check("an address that isn't one");
  });

  for (const [width, percent] of [
    [320, 100],
    [390, 200],
    [320, 200],
  ] as const) {
    test(`nothing cut nor scrolling sideways at ${width} px and ${percent} % text`, async ({
      page,
    }) => {
      test.slow();
      await signInReady(page);
      const check = async (where: string) => {
        await expectWhole(page, where);
        if ((await page.getByRole("dialog").count()) === 0) await expectApart(page, where);
      };
      await openMusic(page, await seedBareTrack(page));
      await setScreen(page, width, percent);
      await more(page).tap();
      await check("bare, « Autres… » unfolded");
      await openMusic(page, (await seedFullArtist(page)).artist);
      await setScreen(page, width, percent);
      await check("artist");

      await openMusic(page, (await seedFullTrack(page, LONG_WORDS)).track);
      await setScreen(page, width, percent);
      await check("track");
      for (const field of ["title", "artist", "notes", "album", "year", "spotify"]) {
        await openField(page, field);
        await check(`${field} open`);
        await leaveField(page, "escape");
        await expect(input(page)).toHaveCount(0);
      }
      await typeInField(page, "soundcloud", "rien");
      await leaveField(page, "enter");
      await expect(message(page)).toBeVisible();
      await check("an address that isn't one");
    });
  }
});

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("in the split panel: changed, undone, whole, and the list follows", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { track } = await seedFullTrack(page, { ...LONG_WORDS, status: "to_listen" });
    const other = await seedBareTrack(page);
    await page.goto("/music/tracks");
    await locators.itemLink(page, other.title).first().click();
    const panel = page.getByRole("complementary", { name: t("item.detailPanel") });
    await expect(panel.getByTestId("item-page")).toHaveAttribute("data-editing", "direct");
    await typeInField(page, "title", "Nightcall (live)");
    await leaveField(page, "enter");
    await expect(locators.itemLink(page, "Nightcall (live)").first()).toBeVisible();
    await undoing(page, t("edit.saved.title"));
    await expect(read(page, "title")).toHaveText(other.title);

    await locators.itemLink(page, track.title).first().click();
    await expect(panel.getByRole("heading", { level: 2 }).first()).toHaveText(track.title);
    await expectWhole(page, "track", "main aside");
    await expectApart(page, "track", "main aside");
    await expectNoSeriousA11yViolations(page, { exclude: COVER });
    for (const field of ["artist", "album", "year", "spotify"]) {
      await openField(page, field);
      await expectWhole(page, `${field} open`, "main aside");
      await leaveField(page, "escape");
      await expect(input(page)).toHaveCount(0);
    }
    await expectVisibleFocus(page, { include: "main aside" });
  });

  test("with the keyboard alone: changed, left, undone, then emptied", async ({ page }) => {
    test.slow();
    await signInReady(page);
    const { track } = await seedFullTrack(page);
    await openMusic(page, track);
    const before = await values(page, track.id);
    const typing = async (words: string) => {
      await page.keyboard.press("Enter");
      await expect(input(page)).toBeFocused();
      await page.keyboard.press("ControlOrMeta+a");
      if (words === "") await page.keyboard.press("Delete");
      else await page.keyboard.type(words);
      await page.keyboard.press("Enter");
    };
    const undone = async () => {
      expect(await values(page, track.id)).not.toEqual(before);
      await tabTo(page, "[data-testid=undo-toast-action]");
      await page.keyboard.press("Enter");
      await expect.poll(() => values(page, track.id)).toEqual(before);
      await expect(toast(page)).toHaveCount(0);
    };
    for (const [field, words] of [
      ["title", "Aerodynamic"],
      ["artist", "Air"],
      ["album", "Homework"],
      ["year", "1997"],
      ["spotify", "https://open.spotify.com/track/2"],
    ] as const) {
      await test.step(field, async () => {
        await tabTo(page, button(field));
        await typing(words);
        await expectFocusOn(page, button(field));
        await undone();
        if (field === "title" || field === "artist") return;
        await tabTo(page, button(field));
        await typing("");
        await expectFocusOn(page, add(field));
        await undone();
      });
    }
  });
});
