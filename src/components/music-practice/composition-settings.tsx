"use client";

import type { ReactNode } from "react";

import { compositionEdit } from "@/application/direct-edit/composition-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import type { AddField } from "@/components/direct-edit/add-line";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectLink } from "@/components/direct-edit/direct-link";
import { DirectNumber } from "@/components/direct-edit/direct-number";
import { DirectText } from "@/components/direct-edit/direct-text";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { OpenMusicLink } from "@/components/music/open-music-link";
import { safeExternalUrl } from "@/domain/external-url";
import { COMPOSITION_LIMITS, type MusicComposition } from "@/domain/music-composition";
import { t } from "@/i18n";

const RULES = TEXT_RULES.composition;
/** The ring of the open field stays clear of its label, above it. */
const OPEN_LINE = "has-data-open:pt-1.5";

/** What is typed in « Tempo »: null when emptied, or why it can't be one. */
export function parseTempo(text: string): number | null | { error: string } {
  const typed = text.trim();
  if (typed === "") return null;
  const tempo = /^\d+$/u.test(typed) ? Number(typed) : Number.NaN;
  const { min, max } = COMPOSITION_LIMITS.tempoBpm;
  if (tempo >= min && tempo <= max) return tempo;
  return { error: t("musicPractice.composition.edit.tempoInvalid", { min, max }) };
}

/** « Prochaine séance », then « Notes »: each with its title as soon as there is a word. */
export function CompositionWords({ composition }: { composition: MusicComposition }) {
  const { id, nextObjective, notes } = composition;
  return (
    <>
      <Words title={t("musicPractice.nextObjective.title")} testId="composition-next-objective">
        <DirectText
          field="nextObjective"
          name={t("musicPractice.composition.edit.name.nextObjective")}
          value={nextObjective}
          rules={RULES.nextObjective!}
          className="font-voice text-[1.0625rem] leading-[1.45] italic"
          placeholder={t("musicPractice.session.objectivePlaceholder")}
          edit={(value) => compositionEdit(id, () => ({ nextObjective: value }))}
          messages={{
            changed: t("musicPractice.composition.edit.saved.nextObjective"),
            added: t("musicPractice.composition.edit.added.nextObjective"),
            removed: t("musicPractice.composition.edit.removed.nextObjective"),
            tooLong: t("musicPractice.composition.edit.tooLong"),
          }}
        />
      </Words>
      <UnfinishedOffer field="nextObjective" />
      <Words title={t("field.notes")} testId="composition-notes">
        <DirectText
          field="notes"
          name={t("musicPractice.composition.edit.name.notes")}
          value={notes}
          rules={RULES.notes!}
          className="font-voice text-[1.0625rem] leading-[1.45]"
          placeholder={t("field.notes")}
          edit={(value) => compositionEdit(id, () => ({ notes: value }))}
          messages={{
            changed: t("musicPractice.composition.edit.saved.notes"),
            added: t("musicPractice.composition.edit.added.notes"),
            removed: t("musicPractice.composition.edit.removed.notes"),
            tooLong: t("musicPractice.composition.edit.notesTooLong"),
          }}
          frame={(text) => <div className="border-l-3 border-musique py-0.5 pl-3">{text}</div>}
        />
      </Words>
      <UnfinishedOffer field="notes" />
    </>
  );
}

function Words({
  title,
  testId,
  children,
}: {
  title: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    // Always mounted: typed words stay on screen until they are read back.
    <section
      aria-labelledby={`${testId}-title`}
      className="flex flex-col gap-2 not-has-[[data-field]]:hidden"
      data-testid={testId}
    >
      <h2 id={`${testId}-title`} className="surtitre">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** « Rangement »: the settings that have a value, one line each. */
export function CompositionSettings({
  composition,
  tracks,
}: {
  composition: MusicComposition;
  /** The « Pistes liées » line, without its label; null when there is none. */
  tracks: ReactNode;
}) {
  const { openField } = useDirectEdit();
  const { id, externalUrl, genreStyle, tempoBpm, mood } = composition;
  const shows = (field: string, value: unknown) => value !== null || openField === field;
  return (
    <>
      <SettingsSection>
        {shows("externalUrl", externalUrl) ? (
          <SettingsLine
            field="externalUrl"
            label={t("musicPractice.composition.field.externalUrl")}
          >
            <DirectLink
              field="externalUrl"
              name={t("musicPractice.composition.edit.name.externalUrl")}
              url={externalUrl}
              check={(text) => (safeExternalUrl(text) === null ? t("edit.link.invalid") : null)}
              edit={(next) => compositionEdit(id, () => ({ externalUrl: next }))}
              messages={{
                changed: t("edit.saved.link"),
                added: t("edit.added.link"),
                removed: t("edit.removed.link"),
              }}
            >
              {safeExternalUrl(externalUrl) === null ? (
                // Written before addresses were checked: shown as it is.
                <span className="[overflow-wrap:anywhere]">{externalUrl}</span>
              ) : (
                <OpenMusicLink
                  url={externalUrl}
                  label={t("musicPractice.composition.edit.openLink")}
                />
              )}
            </DirectLink>
          </SettingsLine>
        ) : null}
        {shows("genreStyle", genreStyle) ? (
          <SettingsLine field="genreStyle" label={t("musicPractice.composition.field.genreStyle")}>
            <div className={OPEN_LINE}>
              <DirectText
                field="genreStyle"
                name={t("musicPractice.composition.edit.name.genreStyle")}
                value={genreStyle}
                rules={RULES.genreStyle!}
                className="text-base leading-snug"
                placeholder={t("musicPractice.composition.field.genreStyle")}
                edit={(value) => compositionEdit(id, () => ({ genreStyle: value }))}
                messages={{
                  changed: t("musicPractice.composition.edit.saved.genreStyle"),
                  added: t("musicPractice.composition.edit.added.genreStyle"),
                  removed: t("musicPractice.composition.edit.removed.genreStyle"),
                  tooLong: t("musicPractice.composition.edit.tooLong"),
                }}
              />
            </div>
          </SettingsLine>
        ) : null}
        {shows("tempoBpm", tempoBpm) ? (
          <SettingsLine field="tempoBpm" label={t("musicPractice.composition.field.tempoBpm")}>
            {/* The weight of the other values. */}
            <div className={`${OPEN_LINE} [&_*]:font-normal`}>
              <Tempo composition={composition} />
            </div>
          </SettingsLine>
        ) : null}
        {shows("mood", mood) ? (
          <SettingsLine field="mood" label={t("musicPractice.composition.field.mood")}>
            <div className={OPEN_LINE}>
              <DirectText
                field="mood"
                name={t("edit.name.mood")}
                value={mood}
                rules={RULES.mood!}
                className="text-base leading-snug"
                placeholder={t("musicPractice.composition.field.mood")}
                edit={(value) => compositionEdit(id, () => ({ mood: value }))}
                messages={{
                  changed: t("edit.saved.mood"),
                  added: t("edit.added.mood"),
                  removed: t("edit.removed.mood"),
                  tooLong: t("musicPractice.composition.edit.tooLong"),
                }}
              />
            </div>
          </SettingsLine>
        ) : null}
        {tracks === null ? null : (
          <SettingsLine field="linkedTrackIds" label={t("musicPractice.linkedTracks")}>
            {tracks}
          </SettingsLine>
        )}
      </SettingsSection>
      {["externalUrl", "genreStyle", "mood"].map((field) => (
        <UnfinishedOffer key={field} field={field} />
      ))}
    </>
  );
}

function Tempo({ composition: { id, tempoBpm } }: { composition: MusicComposition }) {
  const { apply, show } = useDirectEdit();
  return (
    <DirectNumber
      field="tempoBpm"
      name={t("musicPractice.composition.edit.name.tempoBpm")}
      value={tempoBpm}
      read={(count) => t("musicPractice.composition.edit.bpm", { count })}
      parse={parseTempo}
      onCommit={async (next) => {
        const undo = await apply(compositionEdit(id, () => ({ tempoBpm: next })));
        if (undo === null) return;
        const did = next === null ? "removed" : tempoBpm === null ? "added" : "saved";
        show(undo, t(`musicPractice.composition.edit.${did}.tempoBpm`));
      }}
    />
  );
}

/** The « + » line of FR-040, in its order: the first four, then what « Autres… » unfolds. */
export function emptyFields(
  composition: MusicComposition,
  onOpen: (field: string) => void,
): AddField[] {
  const { nextObjective, notes, externalUrl, genreStyle, tempoBpm, mood } = composition;
  const all = [
    {
      field: "nextObjective",
      label: t("musicPractice.nextObjective.title"),
      empty: nextObjective === null,
    },
    { field: "notes", label: t("field.notes"), empty: notes === null },
    {
      field: "externalUrl",
      label: t("musicPractice.composition.field.externalUrl"),
      empty: externalUrl === null,
    },
    {
      field: "genreStyle",
      label: t("musicPractice.composition.field.genreStyle"),
      empty: genreStyle === null,
    },
    {
      field: "tempoBpm",
      label: t("musicPractice.composition.field.tempoBpm"),
      empty: tempoBpm === null,
    },
    { field: "mood", label: t("musicPractice.composition.field.mood"), empty: mood === null },
    {
      field: "linkedTrackIds",
      label: t("musicPractice.composition.edit.label.track"),
      empty: (composition.linkedTrackIds ?? []).length === 0,
    },
  ];
  return all
    .filter(({ empty }) => empty)
    .map(({ field, label }) => ({
      field,
      label,
      name: label.toLocaleLowerCase("fr"),
      onOpen: () => onOpen(field),
    }));
}
