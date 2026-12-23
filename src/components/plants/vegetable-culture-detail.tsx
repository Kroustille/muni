"use client";

import { useState } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { localCalendarDate } from "@/application/fitness/today";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { SettingsLine } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { fieldClasses } from "@/components/ui/field-styles";
import { Toast } from "@/components/ui/Toast";
import { getCultureUseCases } from "@/composition/client";
import type { VegetableCulture } from "@/domain/vegetable-culture";
import type { VegetableMilestoneType } from "@/domain/vegetable-milestone";
import { t, type MessageKey } from "@/i18n";

import { cultureEdit, GardenGone, GardenName, GardenNotes } from "./garden-fields";
import { useGardenReading } from "./use-garden-reading";

const MILESTONES: { type: VegetableMilestoneType; labelKey: MessageKey }[] = [
  { type: "sow", labelKey: "plants.milestone.sow" },
  { type: "transplant", labelKey: "plants.milestone.transplant" },
  { type: "thin", labelKey: "plants.milestone.thin" },
  { type: "harvest", labelKey: "plants.milestone.harvest" },
];

const SHORT_FIELDS = ["variety", "locationNote"] as const;
const back = () => ({ href: "/plants/potager", label: t("plants.potager.title") });

/** Deleted ones included; null when there is none. */
const cultureSource = async (id: string) => {
  const cultures = await getCultureUseCases();
  return {
    read: async () => (await cultures.getCulture(id)) ?? null,
    follow: [cultures.subscribe],
  };
};

export type VegetableCultureDetailProps = {
  cultureId: string;
};

/** A culture of the potager (`/plants/potager/[id]`, 013): edited where it is read (028). */
export function VegetableCultureDetail({ cultureId }: VegetableCultureDetailProps) {
  const { reading, reload } = useGardenReading(cultureSource, cultureId);
  return (
    <DirectEditScope key={cultureId} owner={{ kind: "culture", id: cultureId }} onSaved={reload}>
      <CulturePage stored={reading} />
    </DirectEditScope>
  );
}

function CulturePage({ stored }: { stored: VegetableCulture | null | undefined }) {
  const { shown } = useLastLive(stored);

  if (stored === undefined)
    return <main className="min-h-24" aria-busy="true" data-testid="culture-detail-loading" />;
  if (shown !== null) return <LiveCulture culture={shown} />;
  return (
    <GardenGone
      exists={stored !== null}
      back={back()}
      message={t("plants.culture.notFound")}
      testId="culture-not-found"
    />
  );
}

function LiveCulture({ culture }: { culture: VegetableCulture }) {
  const { open } = useDirectEdit();
  const { id, notes } = culture;
  const of = { kind: "culture", id } as const;

  const add = (field: "variety" | "locationNote" | "notes") => ({
    field,
    label: t(`plants.edit.label.${field}`),
    name: t(`plants.edit.addName.${field}`),
    onOpen() {
      open(field);
      // It opens where it is read: over the notes, which can be long.
      document
        .querySelector(`[data-field="${field}"][data-pattern]`)
        ?.scrollIntoView({ block: "nearest" });
    },
  });

  return (
    <main
      className="flex flex-col gap-4"
      data-editing="direct"
      data-testid="vegetable-culture-detail"
    >
      <DetailBackLink {...back()} />
      <GardenName of={of} title={culture.title} />

      <EditHint />

      <ShortFields culture={culture} />
      <GardenNotes of={of} notes={notes} />

      <AddLine
        fields={[
          ...SHORT_FIELDS.filter((field) => culture[field] === null).map(add),
          ...(notes === null ? [add("notes")] : []),
        ]}
      />

      <Milestones cultureId={id} />
    </main>
  );
}

/** « Variété », then « Emplacement »: one line each, with its label. */
function ShortFields({ culture }: { culture: VegetableCulture }) {
  const { openField } = useDirectEdit();
  const shown = SHORT_FIELDS.filter((field) => culture[field] !== null || openField === field);
  return (
    <>
      {shown.length === 0 ? null : (
        <dl className="@container flex flex-col">
          {shown.map((field) => (
            <SettingsLine key={field} field={field} label={t(`plants.edit.label.${field}`)}>
              {/* The ring of the open field stays clear of its label, above it. */}
              <div className="has-data-open:pt-1.5">
                <DirectText
                  field={field}
                  name={t(`plants.edit.name.${field}`)}
                  value={culture[field]}
                  rules={TEXT_RULES.culture[field]!}
                  className="text-base leading-snug"
                  edit={(value) => cultureEdit(culture.id, { [field]: value })}
                  messages={{
                    changed: t(`plants.edit.saved.${field}`),
                    added: t(`plants.edit.added.${field}`),
                    removed: t(`plants.edit.removed.${field}`),
                    tooLong: t(`plants.edit.tooLong.${field}`),
                  }}
                />
              </div>
            </SettingsLine>
          ))}
        </dl>
      )}
      {SHORT_FIELDS.map((field) => (
        <UnfinishedOffer key={field} field={field} />
      ))}
    </>
  );
}

function Milestones({ cultureId }: { cultureId: string }) {
  const today = localCalendarDate();
  const [activeMilestone, setActiveMilestone] = useState<VegetableMilestoneType | null>(null);
  const [milestoneDate, setMilestoneDate] = useState(today);
  const [dedupeMessage, setDedupeMessage] = useState<string | null>(null);

  const recordMilestone = async (type: VegetableMilestoneType): Promise<void> => {
    const uc = await getCultureUseCases();
    const result = await uc.recordMilestone({
      cultureId,
      milestoneType: type,
      occurredAt: milestoneDate,
    });
    if (result.kind === "deduped") {
      setDedupeMessage(t("plants.dedupe.today"));
      window.setTimeout(() => setDedupeMessage(null), 4000);
    }
    setActiveMilestone(null);
  };

  return (
    <>
      <div className="space-y-2" data-testid="culture-milestones">
        <h2 className="text-base">{t("plants.potager.nav")}</h2>
        <div className="flex flex-wrap gap-2">
          {MILESTONES.map((m) => (
            <Button
              key={m.type}
              type="button"
              variant="secondary"
              data-testid={`culture-milestone-${m.type}`}
              onClick={() => {
                setActiveMilestone(m.type);
                setMilestoneDate(today);
              }}
            >
              {t(m.labelKey)}
            </Button>
          ))}
        </div>
        {activeMilestone !== null ? (
          <div
            className={cardClasses({ padding: "sm", className: "flex flex-wrap items-end gap-2" })}
          >
            <input
              type="date"
              max={today}
              value={milestoneDate}
              onChange={(e) => setMilestoneDate(e.target.value)}
              className={fieldClasses()}
              aria-label={t("plants.care.date")}
              data-testid="culture-milestone-date"
            />
            <Button
              type="button"
              variant="secondary"
              data-testid="culture-milestone-save"
              onClick={() => void recordMilestone(activeMilestone)}
            >
              {t("plants.action.save")}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setActiveMilestone(null)}>
              {t("action.cancel")}
            </Button>
          </div>
        ) : null}
      </div>

      {dedupeMessage !== null ? <Toast message={dedupeMessage} /> : null}
    </>
  );
}
