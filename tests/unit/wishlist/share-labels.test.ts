import { describe, expect, it } from "vitest";

import type { ShareView } from "@/application/wishlist/wishlist-share-client";
import {
  shareDateLabel,
  shareStatusLine,
  withShareDate,
} from "@/components/wishlist/share-labels";
import type { ShareStatus } from "@/domain/wishlist";
import { t } from "@/i18n";

const share = (overrides: Partial<ShareStatus> = {}): ShareStatus => ({
  displayName: "Mes envies",
  createdAt: "2026-12-10T10:00:00.000Z",
  expiresAt: "2027-03-10T10:00:00.000Z",
  state: "active",
  ...overrides,
});

const clock = { today: "2026-12-11", timeZone: "Europe/Paris" };

describe("share status line (card and Réglages)", () => {
  it("never guesses before the server answered", () => {
    for (const view of [
      { kind: "loading" },
      { kind: "offline" },
      { kind: "error" },
      { kind: "none" },
    ] as ShareView[]) {
      expect(shareStatusLine(view, clock)).toBe(t("wishlist.share.card.none"));
    }
  });

  it("says until when an active link works", () => {
    const view: ShareView = { kind: "active", share: share(), url: "u" };
    expect(shareStatusLine(view, clock)).toBe("Lien actif · valable jusqu'au 10 mars 2027");
  });

  it("says when a link expired, that it stopped working, or that sharing is off", () => {
    expect(
      shareStatusLine({ kind: "expired", share: share({ state: "expired" }) }, clock),
    ).toBe("Ton lien a expiré le 10 mars 2027.");
    expect(
      shareStatusLine({ kind: "invalidated", share: share({ state: "invalidated" }) }, clock),
    ).toBe(t("wishlist.share.invalidated"));
    expect(shareStatusLine({ kind: "unavailable", share: null }, clock)).toBe(
      t("wishlist.share.unavailable"),
    );
  });

  it("never doubles the full stop after an abbreviated month", () => {
    const view: ShareView = {
      kind: "expired",
      share: share({ state: "expired", expiresAt: "2026-12-01T10:00:00.000Z" }),
    };
    expect(shareStatusLine(view, clock)).toBe("Ton lien a expiré le 1er déc.");
    expect(withShareDate(t("wishlist.share.expired.body"), "1er déc.")).toBe(
      "Ton lien a expiré le 1er déc. Personne ne peut plus l'ouvrir.",
    );
    expect(withShareDate(t("wishlist.share.validUntil"), "1er déc.")).toBe(
      "Valable jusqu'au 1er déc.",
    );
  });

  it("formats dates in the device's time zone, without the year when it is this year's", () => {
    expect(shareDateLabel("2027-03-10T23:30:00.000Z", clock)).toBe("11 mars 2027");
    expect(shareDateLabel("2026-12-24T10:00:00.000Z", clock)).toBe("24 déc.");
  });
});
