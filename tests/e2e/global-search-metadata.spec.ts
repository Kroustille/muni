import { expect, test } from "@playwright/test";
import { addItem, openItem, openList, setItemFields, signIn } from "./list-helpers";
import { openSearch, searchFor, searchLocators } from "./search-helpers";

test("global search matches book author metadata", async ({ page, context }) => {
  await signIn(page);
  const title = "Roman discret";
  await addItem(page, "book", title);
  await openList(page, "books");
  await openItem(page, title);
  await setItemFields(page, { author: "AuteurUnique" });

  await openSearch(page);
  await context.setOffline(true);
  await searchFor(page, "auteurunique");
  await expect(searchLocators.resultRow(page, title)).toBeVisible();
});
