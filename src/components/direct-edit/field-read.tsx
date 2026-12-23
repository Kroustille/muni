"use client";

import type { ReactNode } from "react";

import { FieldButton } from "./field-button";

/**
 * A value read on the page and edited elsewhere (028 FR-006): its choices, or its small sheet.
 * A tap on it opens; the keyboard and screen readers have the button beside it.
 */
export function FieldRead({
  field,
  pattern,
  name,
  value,
  onOpen,
  className = "",
  children,
}: {
  field: string;
  pattern: "choice" | "date" | "person";
  /** « la date ». */
  name: string;
  /** Said by the button, when the text beside it isn't enough. */
  value?: string;
  /** Called inside the tap. */
  onOpen(): void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`direct-edit direct-edit-short w-fit max-w-full ${className}`}
      data-field={field}
      data-pattern={pattern}
    >
      <div
        className="flex min-h-11 min-w-11 cursor-pointer items-center rounded-control hover:bg-encre/7 active:bg-encre/7"
        data-testid="edit-read"
        onClick={onOpen}
      >
        {children}
      </div>
      <FieldButton name={name} value={value} onOpen={onOpen} />
    </div>
  );
}
