"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/Button";
import { getEditHint } from "@/composition/client";
import { t } from "@/i18n";

type Shown = { mouse: boolean; ended: boolean };

/** « Touche un texte pour le modifier. », under the header of the first three pages (FR-009). */
export function EditHint() {
  const [shown, setShown] = useState<Shown | null>(null);
  const counted = useRef(false);

  useLayoutEffect(() => {
    const hint = getEditHint();
    if (!counted.current) {
      counted.current = true;
      const mouse = window.matchMedia("(hover: hover)").matches;
      if (hint.onPage()) setShown({ mouse, ended: false });
    }
    return hint.subscribe(() => setShown((now) => now && { ...now, ended: true }));
  }, []);

  if (shown === null) return null;
  return (
    <EditHintLine
      {...shown}
      onOk={() => {
        getEditHint().end();
        setShown(null);
      }}
    />
  );
}

/**
 * A first edit ends it while its tap may still be landing on something below: the words go, their
 * room stays until the page is left (FR-008).
 */
export function EditHintLine({ mouse, ended, onOk }: Shown & { onOk(): void }) {
  return (
    <div
      className={`flex flex-wrap items-center gap-x-5 text-sm text-sourdine ${ended ? "invisible" : ""}`}
      data-testid="edit-hint"
    >
      <p>{t(mouse ? "edit.hint.mouse" : "edit.hint.touch")}</p>
      <Button variant="quiet" size="sm" className="-ml-3" onClick={onOk} data-testid="edit-hint-ok">
        {t("edit.hint.ok")}
      </Button>
    </div>
  );
}
