import { expect, test, type Locator, type Page } from "@playwright/test";

import { PHONE, signInReady, t } from "./code-projects-helpers";
import { fieldNames, leaveField, openField } from "./direct-edit-helpers";
import {
  builtPages,
  isBuilt,
  LAST_STAGE,
  STAGE_BUILT,
  TABLE,
  type Change,
  type FieldRow,
  type PageRow,
  type Walk,
} from "./direct-edit-table";

/**
 * 028 T2835: walks the table of FR-040. Each field opens with the gesture of its pattern, is
 * changed, then undone to the exact value it had (SC-002), and has one place on its page: a field
 * or a « + », once (SC-003). No page keeps « Modifier » nor « Enregistrer ».
 */
test.use(PHONE);

// Each test has its own account, and the whole file would last minutes in one worker.
test.describe.configure({ mode: "parallel" });

const toast = (page: Page) => page.getByTestId("undo-toast");
/** `quote:{id}` stands for every field of that family. */
const FAMILY = "{id}";
const box = (page: Page, field: string) =>
  page
    .locator(
      field.endsWith(FAMILY)
        ? `[data-field^="${field.slice(0, -FAMILY.length)}"][data-pattern]`
        : `[data-field="${field}"][data-pattern]`,
    )
    .filter({ visible: true });

/** What the page offers, with the names of the table. */
async function namesOf(page: Page): ReturnType<typeof fieldNames> {
  const { fields, adds } = await fieldNames(page);
  const family = (name: string) => name.replace(/^(quote|lineTrack|dayNote):.+$/u, `$1:${FAMILY}`);
  return { fields: fields.map(family), adds: adds.map(family) };
}

async function openPage(page: Page, walk: Walk, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator(walk.ready).first()).toBeVisible();
}

async function seeded(page: Page, row: PageRow): Promise<Walk> {
  if (row.walk === undefined) throw new Error(`« ${row.page} » is built: give it its \`walk\``);
  await signInReady(page);
  return row.walk;
}

/** The gesture that follows the opening, and whatever leaves the field for good. */
async function change(page: Page, opened: Locator, how: Change): Promise<void> {
  if ("type" in how) {
    await opened.fill(how.type);
    await leaveField(page, "escape");
  } else if ("choose" in how) {
    await opened.locator(`[data-value="${how.choose}"]`).tap();
  } else if ("day" in how) {
    await opened.getByText(t("edit.date.yesterday"), { exact: true }).tap();
  } else if ("pick" in how) {
    await opened.getByTestId("link-picker-result").filter({ hasText: how.pick }).tap();
    await page.keyboard.press("Escape");
  } else if ("by" in how) {
    await how.by(opened, page);
  } else {
    await opened.tap();
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** The field's own name: of a family, the first one shown, or offered by its « + ». */
async function nameOf(page: Page, field: string): Promise<string> {
  if (!field.endsWith(FAMILY)) return field;
  const start = field.slice(0, -FAMILY.length);
  const first = box(page, field)
    .or(page.locator(`[data-add^="${start}"]`))
    .first();
  return first.evaluate((el: HTMLElement) => (el.dataset.field ?? el.dataset.add)!);
}

/** Changes the field with its own gesture, then undoes it: the device holds what it held. */
async function walkField(page: Page, walk: Walk, id: string, row: FieldRow): Promise<void> {
  const how = row.change;
  if (how === undefined) throw new Error(`« ${row.field} » is built: give it its \`change\``);
  const before = await walk.stored(page, id);
  const name = await nameOf(page, row.field);
  await change(page, await openField(page, name), how);
  if (row.back !== undefined) {
    await expect.poll(() => walk.stored(page, id)).not.toEqual(before);
    await expect(toast(page)).toHaveCount(0);
    await change(page, await openField(page, name), row.back);
    await expect.poll(() => walk.stored(page, id)).toEqual(before);
    return;
  }
  await expect(toast(page)).toBeVisible();
  expect(await walk.stored(page, id)).not.toEqual(before);
  await page.getByTestId("undo-toast-action").tap();
  await expect.poll(() => walk.stored(page, id)).toEqual(before);
  await expect(toast(page)).toHaveCount(0);
}

/** A page is undone by the same buttons, or by typing the first one again: no toast (FR-022). */
async function walkNumber(page: Page, walk: Walk, id: string, row: FieldRow): Promise<void> {
  if (row.change === undefined || !("type" in row.change))
    throw new Error(`« ${row.field} »: type`);
  const before = await walk.stored(page, id);
  const input = await openField(page, row.field);
  const was = await input.inputValue();
  await change(page, input, row.change);
  await expect.poll(() => walk.stored(page, id)).not.toEqual(before);
  await expect(toast(page)).toHaveCount(0);
  await change(page, await openField(page, row.field), { type: was });
  await expect.poll(() => walk.stored(page, id)).toEqual(before);
}

/** One way to edit: the page itself. */
async function expectNoForm(page: Page, { keepsEdit }: PageRow): Promise<void> {
  for (const name of keepsEdit ? [t("action.save")] : [t("action.edit"), t("action.save")]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  }
}

test("no page waits for a stage already built, and every « + » is a field", () => {
  for (const row of TABLE) {
    const { page, walk, fields, adds, other } = row;
    expect(walk !== undefined, `${page}: \`walk\``).toBe(isBuilt(row));
    const names = fields.map(({ field }) => field);
    expect(new Set(names).size, `${page}: a field in two places`).toBe(names.length);
    for (const { field } of other?.fields ?? []) expect(names, page).not.toContain(field);
    expect(names, page).toEqual(expect.arrayContaining(adds.filter((add) => add !== "|")));
  }
  expect(STAGE_BUILT).toBeLessThanOrEqual(LAST_STAGE);
});

for (const row of builtPages) {
  test.describe(row.page, () => {
    test("with everything filled: each field once, no « + », no « Modifier »; then each one opened, changed, undone", async ({
      page,
    }) => {
      test.slow();
      const walk = await seeded(page, row);
      const { path, id } = await walk.full(page);
      await openPage(page, walk, path);
      const expected = row.fields.map(({ field }) => field);
      await expect.poll(() => namesOf(page)).toEqual({ fields: expected, adds: [] });
      for (const { field, pattern } of row.fields) {
        await expect(box(page, field), field).toHaveAttribute("data-pattern", pattern);
      }
      await expect(page.getByTestId("edit-add-line")).toHaveCount(0);
      await expectNoForm(page, row);

      for (const field of row.fields) {
        await test.step(field.field, () => walkField(page, walk, id, field));
      }
    });

    test("with nothing filled: the « + » line, in order; then each field from its « + », filled, undone", async ({
      page,
    }) => {
      test.slow();
      const walk = await seeded(page, row);
      // Seeds the names to pick from, then the page without anything.
      await walk.full(page);
      const { path, id } = await walk.bare(page);
      await openPage(page, walk, path);
      const fold = row.adds.indexOf("|");
      const first = fold === -1 ? row.adds : row.adds.slice(0, fold);
      await expect.poll(() => namesOf(page)).toEqual({ fields: walk.always, adds: first });
      const adds = row.adds.filter((add) => add !== "|");
      if (fold !== -1) {
        await page.getByTestId("edit-add-more").tap();
        await expect.poll(() => namesOf(page)).toEqual({ fields: walk.always, adds });
      }
      await expectNoForm(page, row);

      for (const add of adds) {
        const field = row.fields.find((one) => one.field === add)!;
        await test.step(add, async () => {
          await expect(box(page, add)).toHaveCount(0);
          await walkField(page, walk, id, field);
          // Emptied again: its « + » is back, and only it.
          await expect.poll(async () => (await namesOf(page)).fields).toEqual([...walk.always]);
        });
      }
    });

    if (row.other !== undefined) {
      const { seed, fields } = row.other;
      test("the fields of its other state: once, opened, changed back", async ({ page }) => {
        const walk = await seeded(page, row);
        const { path, id } = await seed(page);
        await openPage(page, walk, path);
        for (const field of fields) {
          await expect(box(page, field.field)).toHaveCount(1);
          await expect(box(page, field.field)).toHaveAttribute("data-pattern", field.pattern);
          const walkIt = field.pattern === "number" ? walkNumber : walkField;
          await walkIt(page, walk, id, field);
        }
      });
    }
  });
}
