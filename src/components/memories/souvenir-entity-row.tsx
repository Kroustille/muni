"use client";

import { useEffect, useRef, useState } from "react";

import type { LinkCandidate } from "@/application/links/link-search";
import { changeSouvenirLinks } from "@/application/links/souvenir-link-actions";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { LinkPicker } from "@/components/links/link-picker";
import { EntityChip } from "@/components/people-places/souvenir-entity-field";
import { Button } from "@/components/ui/Button";
import { MAX_LINKS } from "@/domain/memories-growth-shared";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { t, tPlural } from "@/i18n";

import { createLinkPicks, souvenirEdit } from "./souvenir-edits";
import { linkKey, linkTitle } from "./souvenir-format";

export type EntityField = "with" | "where";
type EntityKind = "person" | "place";

const KIND: Record<EntityField, EntityKind> = { with: "person", where: "place" };

const ofKind = (links: readonly SouvenirLink[], kind: EntityKind) =>
  links.filter((link) => link.kind === kind);

/** « Personnes ajoutées », « Lieu retiré »: what the whole sheet did. */
export function entityMessage(
  field: EntityField,
  before: readonly SouvenirLink[],
  after: readonly SouvenirLink[],
): string {
  const was = ofKind(before, KIND[field]).length;
  const now = ofKind(after, KIND[field]).length;
  if (was === 0 && now > 0) return tPlural(`edit.added.${field}`, now);
  if (now === 0 && was > 0) return tPlural(`edit.removed.${field}`, was);
  return t(`edit.saved.${field}`);
}

function candidatesOf(
  links: readonly SouvenirLink[],
  resolved: ReadonlyMap<string, ResolvedSouvenirLink>,
): LinkCandidate[] {
  return links.map((link) => {
    const row = resolved.get(linkKey(link));
    return {
      ref: { kind: link.kind, id: link.id },
      summary: {
        title: row ? linkTitle(row) : t("links.missing"),
        date: null,
        excerpt: null,
        itemType: null,
      },
    };
  });
}

const linksOf = (selection: readonly LinkCandidate[], kind: EntityKind): SouvenirLink[] =>
  selection.map(({ ref }) => ({ kind, id: ref.id }));

/**
 * « Avec » or « Où » on a souvenir's page (028 FR-006): chips that open their page, then
 * « Changer ». Nothing while empty: the « + » line opens the picker. Each pick is saved at once.
 */
export function SouvenirEntityRow({
  field,
  souvenir,
  resolved,
  picking,
  onPick,
  onClose,
}: {
  field: EntityField;
  souvenir: Souvenir;
  resolved: ReadonlyMap<string, ResolvedSouvenirLink>;
  /** The picker is open. */
  picking: boolean;
  /** « Changer ». */
  onPick(): void;
  onClose(): void;
}) {
  const { apply, show, save } = useDirectEdit();
  const kind = KIND[field];
  const { id, links } = souvenir;
  const own = ofKind(links, kind);

  const [picks] = useState(() =>
    createLinkPicks({
      souvenirId: id,
      apply,
      show,
      say: (before, after) => entityMessage(field, before, after),
    }),
  );
  /** What the last pick left, to tell what the next one changes. */
  const selected = useRef<readonly SouvenirLink[]>([]);
  if (!picking) selected.current = own;

  const rowRef = useRef<HTMLDivElement>(null);
  const [closings, setClosings] = useState(0);
  const focusLost = useRef(false);
  /** Whether the last pick leaves someone here; null without a pick. */
  const leavesSome = useRef<boolean | null>(null);
  const filled = own.length > 0;
  // The « + » or the « Changer » that opened the picker may be gone: the other one has the focus.
  useEffect(() => {
    if (!focusLost.current) return;
    // Saved, not read back yet: the button that has the focus now is about to go.
    if (leavesSome.current !== null && leavesSome.current !== filled) return;
    leavesSome.current = null;
    if (document.activeElement !== document.body) {
      focusLost.current = false;
      return;
    }
    const next =
      rowRef.current?.querySelector<HTMLElement>("[data-testid=edit-change]") ??
      document.querySelector<HTMLElement>(`[data-add="${field}"]`);
    if (!next) return;
    focusLost.current = false;
    next.focus({ preventScroll: true });
  }, [closings, filled, field]);

  return (
    <>
      {filled ? (
        <div
          ref={rowRef}
          className="flex flex-col"
          data-testid={`souvenir-${field}`}
          data-field={field}
          data-pattern="people"
        >
          <span className="text-[0.8125rem] font-semibold text-encre">
            {t(field === "with" ? "memories.field.with" : "memories.field.where")}
          </span>
          <div className="flex min-h-11 flex-wrap items-center gap-x-2">
            {own.map((link) => {
              const row = resolved.get(linkKey(link));
              if (row === undefined) return null;
              // Someone deleted can be let go here (017 FR-017): there is no page to open.
              const gone = row.state !== "present" || row.deleted === true;
              const letGo = () =>
                void save(
                  souvenirEdit(id, (current) => ({
                    links: current.links.filter((other) => linkKey(other) !== linkKey(link)),
                  })),
                  tPlural(`edit.removed.${field}`, 1),
                );
              return (
                <EntityChip
                  key={linkKey(link)}
                  resolved={row}
                  onRemove={gone ? letGo : undefined}
                />
              );
            })}
            <Button variant="quiet" size="sm" data-testid="edit-change" onClick={onPick}>
              <span>
                {t("edit.change")}
                <span className="sr-only"> {t(`edit.name.${field}`)}</span>
              </span>
            </Button>
          </div>
        </div>
      ) : null}
      <LinkPicker
        open={picking}
        onClose={onClose}
        title={t(`edit.label.${field}`)}
        kinds={[kind]}
        initialSelection={candidatesOf(own, resolved)}
        maxSelected={MAX_LINKS - (links.length - own.length)}
        live={{
          async onPick(selection, created) {
            const next = linksOf(selection, kind);
            await picks.pick(changeSouvenirLinks(selected.current, next), created);
            selected.current = next;
            leavesSome.current = next.length > 0;
          },
          onClosed() {
            picks.closed();
            focusLost.current = true;
            setClosings((count) => count + 1);
          },
        }}
      />
    </>
  );
}
