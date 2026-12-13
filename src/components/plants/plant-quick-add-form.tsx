"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { fieldClasses } from "@/components/ui/field-styles";
import { t } from "@/i18n";

export type PlantQuickAddFormProps = {
  /** `plant` or `potager`: test ids `{prefix}-quick-add`, `-input`, `-submit`. */
  testIdPrefix: "plant" | "potager";
  label: string;
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
};

/** A name and « Ajouter » under the Plantes and Potager lists (a name is enough, 013). */
export function PlantQuickAddForm({
  testIdPrefix,
  label,
  placeholder,
  onAdd,
}: PlantQuickAddFormProps) {
  const [title, setTitle] = useState("");

  return (
    <form
      className="flex gap-2 border-t border-trait pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = title.trim();
        if (trimmed.length === 0) return;
        void onAdd(trimmed).then(() => setTitle(""));
      }}
      data-testid={`${testIdPrefix}-quick-add`}
    >
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        aria-label={label}
        placeholder={placeholder}
        className={fieldClasses({ className: "min-w-0 flex-1" })}
        data-testid={`${testIdPrefix}-quick-add-input`}
      />
      <Button type="submit" variant="secondary" data-testid={`${testIdPrefix}-quick-add-submit`}>
        {t("plants.quickAdd.submit")}
      </Button>
    </form>
  );
}
