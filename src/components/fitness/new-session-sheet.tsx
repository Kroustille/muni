"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { getFitnessSessionTemplateUseCases } from "@/composition/client";
import { isValidTemplateTitle } from "@/application/fitness/session-template";
import { t } from "@/i18n";

/**
 * « Nouvelle séance » (019 ui-routes): only a title, then the séance page. A blank title
 * creates nothing.
 */
export function NewSessionSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = isValidTemplateTitle(title);

  const create = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const uc = await getFitnessSessionTemplateUseCases();
      const template = await uc.createTemplate({ title });
      setTitle("");
      onClose();
      router.push(`/fitness/sessions/${template.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("fitness.sessions.new")}
      testId="fitness-new-session-sheet"
      footer={
        <Button
          type="submit"
          form="fitness-new-session-form"
          fullWidth
          disabled={!valid || busy}
          data-testid="fitness-new-session-create"
        >
          {t("fitness.sessions.create")}
        </Button>
      }
    >
      <form
        id="fitness-new-session-form"
        className="pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <TextField
          label={t("fitness.sessions.newTitleLabel")}
          value={title}
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          className="text-base"
          data-testid="fitness-new-session-title"
          onChange={(event) => setTitle(event.target.value)}
        />
      </form>
    </Sheet>
  );
}
