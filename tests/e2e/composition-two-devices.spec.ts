import { expect, test } from "@playwright/test";

import {
  COMPOSITIONS,
  openComposition,
  openSecondDevice,
  quickAddComposition,
  reloadUntilVisible,
  sessionRows,
  signInToCompositions,
} from "./composition-helpers";
import { leaveField, typeInField } from "./direct-edit-helpers";

/** 022 US2 FR-044, SC-004: one session started on a device and ended on another. */

test.use({ viewport: { width: 390, height: 844 } });

test("started on A, ended on B: one identical session; A's note and B's answer both kept", async ({
  page: pageA,
  browser,
}) => {
  await signInToCompositions(pageA);
  await quickAddComposition(pageA, "Deux appareils");
  await openComposition(pageA, "Deux appareils");
  await pageA.getByTestId("composition-session-start").click();
  await pageA.getByTestId("session-objective").fill("caler les transitions");
  await pageA.getByTestId("session-start-submit").click();
  await expect(pageA.getByTestId("composition-running")).toBeVisible();

  const second = await openSecondDevice(browser, pageA);
  const pageB = second.page;
  try {
    await pageB.goto(COMPOSITIONS);
    await reloadUntilVisible(
      pageB,
      pageB.locator('[data-testid^="composition-row-"]').filter({ hasText: "Deux appareils" }),
    );
    await openComposition(pageB, "Deux appareils");
    await reloadUntilVisible(pageB, pageB.getByTestId("composition-running"));

    // A writes a note offline while B ends the session with « Oui ».
    await pageA.context().setOffline(true);
    await sessionRows(pageA).first().click();
    await typeInField(pageA, "note", "la nappe s'en va");
    await leaveField(pageA, "ok");
    await expect(pageA.getByTestId("edit-input")).toHaveCount(0);
    await pageA.keyboard.press("Escape");
    await expect(pageA.getByTestId("session-edit-sheet")).toHaveCount(0);
    await expect(sessionRows(pageA).first()).toContainText("la nappe s'en va");

    await pageB.getByTestId("composition-session-end").click();
    await pageB.getByTestId("session-reached-yes").click();
    await pageB.getByTestId("session-end-submit").click();
    await expect(pageB.getByTestId("composition-running")).toHaveCount(0);
    await expect(sessionRows(pageB).first()).toContainText("caler les transitions — atteint");

    await pageA.context().setOffline(false);
    const both = (page: typeof pageA) =>
      sessionRows(page)
        .filter({ hasText: "la nappe s'en va" })
        .filter({ hasText: "caler les transitions — atteint" });
    await reloadUntilVisible(pageA, both(pageA));
    await reloadUntilVisible(pageB, both(pageB));
    await expect(sessionRows(pageA)).toHaveCount(1);
    await expect(sessionRows(pageB)).toHaveCount(1);
    await expect(pageA.getByTestId("composition-running")).toHaveCount(0);
    const rowA = await sessionRows(pageA).first().innerText();
    const rowB = await sessionRows(pageB).first().innerText();
    expect(rowA).toBe(rowB);
  } finally {
    await pageA.context().setOffline(false);
    await second.context.close();
  }
});
