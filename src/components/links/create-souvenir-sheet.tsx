"use client";

import { useState } from "react";
import { localCalendarDate } from "@/domain/music-practice-dates";
import type { DomainId } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";

export type CreateSouvenirSheetProps = {
  open: boolean;
  onClose: () => void;
  /** The entity the new souvenir will be linked to. */
  targetTitle: string;
  targetDomain?: DomainId;
  onCreate: (input: { title: string; occurredOn: string }) => Promise<void>;
};

/** « Créer un souvenir » prefilled with the link to the current entity (016 FR-035, 015 FR-005). */
export function CreateSouvenirSheet(props: CreateSouvenirSheetProps) {
  if (!props.open) return null;
  return <CreateSouvenirForm {...props} />;
}

function CreateSouvenirForm({
  onClose,
  targetTitle,
  targetDomain,
  onCreate,
}: CreateSouvenirSheetProps) {
  const today = localCalendarDate();
  const [title, setTitle] = useState(targetTitle);
  const [occurredOn, setOccurredOn] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = title.trim() !== "" && occurredOn !== "" && occurredOn <= today;

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate({ title: title.trim(), occurredOn });
      onClose();
    } catch {
      setError(t("links.create.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("links.createSouvenir")}
      testId="create-souvenir-sheet"
      footer={
        <Button fullWidth disabled={busy || !valid} onClick={() => void submit()}>
          {t("links.create.submit")}
        </Button>
      }
    >
      <form
        className="flex flex-col gap-4 pt-1"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label={t("field.title")}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          autoComplete="off"
        />
        <TextField
          label={t("links.create.date")}
          type="date"
          value={occurredOn}
          max={today}
          onChange={(event) => setOccurredOn(event.target.value)}
        />
        <div data-testid="create-souvenir-link">
          <Chip domain={targetDomain}>
            {t("links.create.linkedTo").replace("{title}", targetTitle)}
          </Chip>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-erreur">
            {error}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}
