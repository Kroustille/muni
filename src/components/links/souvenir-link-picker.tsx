"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import type { LinkedKind } from "@/application/links/link-view";
import { changeSouvenirLinks, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { MAX_LINKS } from "@/domain/memories-growth-shared";
import type { SouvenirLink } from "@/domain/souvenir";
import { getClientLinks } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";
import { LinkPicker } from "./link-picker";

/** What a souvenir can link to (015 data-model R3; items exclude shopping in the search). */
const SOUVENIR_TARGETS: readonly LinkedKind[] = [
  "item",
  "fitness_workout",
  "plant",
  "code_project",
];
/** People and places are picked from « Avec » and their pages (017); this picker keeps them. */
const isEntityLink = (link: SouvenirLink): boolean =>
  link.kind === "person" || link.kind === "place";

async function candidatesFor(links: readonly SouvenirLink[]): Promise<LinkCandidate[]> {
  const { linkView } = await getClientLinks();
  return Promise.all(
    links.map(async (link) => {
      const ref = { kind: link.kind, id: link.id };
      const summary = (await linkView.resolve(ref)) ?? {
        title: t("links.missing"),
        date: null,
        excerpt: null,
        itemType: null,
      };
      return { ref, summary };
    }),
  );
}

const linksOf = (selection: readonly LinkCandidate[]): SouvenirLink[] =>
  selection.flatMap((candidate) => toSouvenirLink(candidate.ref) ?? []);

/** 028: each pick is saved at once, on the links as they are now. */
export type LiveSouvenirLinks = {
  onPick(change: (current: readonly SouvenirLink[]) => SouvenirLink[]): Promise<void>;
  /** Once per opening, however it ends, after the last pick is saved. */
  onClosed(): void;
};

/**
 * « Relier à… » on the souvenir side (sheet and detail, 015 T1525): opens the shared LinkPicker
 * over items, workouts and plants and hands back the whole new link set. Fills
 * `SOUVENIR_LINK_PICKER` in `src/components/memories/souvenir-link-picker-slot.ts`.
 */
export function SouvenirLinkPickerTrigger({
  links,
  onChange,
  live,
}: {
  links: readonly SouvenirLink[];
  /** « Terminé ». Unused when `live`. */
  onChange?: (links: SouvenirLink[]) => void;
  live?: LiveSouvenirLinks;
}) {
  const [initial, setInitial] = useState<LinkCandidate[] | null>(null);
  /** What the last pick left, to tell what the next one changes. */
  const picked = useRef<readonly LinkCandidate[]>([]);

  return (
    <>
      <Button
        variant="quiet"
        size="sm"
        // On a page, its « + » lines up with the card's title and rows.
        className={live ? "-ml-3" : ""}
        onClick={() =>
          void candidatesFor(links.filter((link) => !isEntityLink(link))).then((candidates) => {
            picked.current = candidates;
            setInitial(candidates);
          })
        }
        data-testid="souvenir-link-picker"
      >
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {t("links.link")}
      </Button>
      <LinkPicker
        open={initial !== null}
        onClose={() => setInitial(null)}
        kinds={SOUVENIR_TARGETS}
        initialSelection={initial ?? []}
        maxSelected={MAX_LINKS - links.filter(isEntityLink).length}
        onDone={(selection) => onChange?.([...links.filter(isEntityLink), ...linksOf(selection)])}
        live={
          live && {
            async onPick(selection) {
              await live.onPick(changeSouvenirLinks(linksOf(picked.current), linksOf(selection)));
              picked.current = selection;
            },
            onClosed: live.onClosed,
          }
        }
      />
    </>
  );
}
