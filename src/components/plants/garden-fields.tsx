"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import type { FieldEdit } from "@/application/direct-edit/types";
import type { CulturePatch } from "@/application/plants-garden/culture-use-cases";
import type { PlantPatch } from "@/application/plants-garden/plant-use-cases";
import { DetailBackLink } from "@/components/DetailBackLink";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

type GardenRef = { kind: "plant" | "culture"; id: string };

/** `change` may run twice: a pure function. */
export const plantEdit = (id: string, patch: PlantPatch): FieldEdit => ({
  owner: { kind: "plant", id },
  change: () => patch,
});
export const cultureEdit = (id: string, patch: CulturePatch): FieldEdit => ({
  owner: { kind: "culture", id },
  change: () => patch,
});
const gardenEdit = (
  { kind, id }: GardenRef,
  patch: Pick<PlantPatch & CulturePatch, "title" | "notes">,
): FieldEdit => (kind === "plant" ? plantEdit(id, patch) : cultureEdit(id, patch));

/** The name of a plant or of a culture, the title of its page. */
export function GardenName({ of, title }: { of: GardenRef; title: string }) {
  return (
    <header>
      <DirectText
        field="title"
        name={t("edit.name.name")}
        as="h1"
        value={title}
        rules={TEXT_RULES[of.kind].title!}
        className="text-2xl leading-[1.1] tracking-[-0.01em]"
        edit={(value) => gardenEdit(of, { title: value ?? "" })}
        messages={{
          changed: t("edit.saved.name"),
          blank: t("edit.nameBack"),
          tooLong: t("plants.edit.tooLong.name"),
        }}
      />
      <UnfinishedOffer field="title" />
    </header>
  );
}

/** « Notes », with its title as soon as there is a word, or a cursor. */
export function GardenNotes({ of, notes }: { of: GardenRef; notes: string | null }) {
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <section
        aria-labelledby="garden-notes-title"
        className="flex flex-col gap-2 not-has-[[data-field]]:hidden"
        data-testid="garden-notes"
      >
        <h2 id="garden-notes-title" className="surtitre">
          {t("plants.field.notes")}
        </h2>
        <DirectText
          field="notes"
          name={t("plants.edit.name.notes")}
          value={notes}
          rules={TEXT_RULES[of.kind].notes!}
          className="font-voice text-[1.0625rem] leading-[1.45]"
          placeholder={t("plants.edit.notesPlaceholder")}
          edit={(value) => gardenEdit(of, { notes: value })}
          messages={{
            changed: t("plants.edit.saved.notes"),
            added: t("plants.edit.added.notes"),
            removed: t("plants.edit.removed.notes"),
            tooLong: t("plants.edit.tooLong.notes"),
          }}
          frame={(text) => <div className="border-l-3 border-plante py-0.5 pl-3">{text}</div>}
        />
      </section>
      <UnfinishedOffer field="notes" />
    </>
  );
}

/** A plant or a culture that was deleted, or never there. */
export function GardenGone({
  exists,
  back,
  message,
  testId,
}: {
  exists: boolean;
  back: { href: string; label: string };
  /** When there never was one. */
  message: string;
  testId: string;
}): ReactNode {
  const { owner } = useDirectEdit();
  return (
    <main className="flex flex-col gap-4">
      <DetailBackLink {...back} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid={testId}>
          {exists ? t("edit.gone") : message}
        </p>
        {exists ? <GoneRestore owner={owner} /> : null}
        <Link href={back.href} className={buttonClasses({ variant: "secondary" })}>
          {back.label}
        </Link>
      </div>
    </main>
  );
}
