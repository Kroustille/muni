"use client";

import { Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { EditTargetGoneError } from "@/application/direct-edit/types";
import { IconButton } from "@/components/ui/IconButton";
import { t } from "@/i18n";

import { fieldLabel } from "./direct-text-logic";
import { FieldButton } from "./field-button";
import { numberText, stepFrom, type NumberStep } from "./typed-field-logic";
import { FieldMessage, inputProps, ReadGround } from "./typed-field-parts";
import { useTypedField } from "./use-typed-field";

export type DirectNumberProps = {
  field: string;
  /** « la page » */
  name: string;
  value: number | null;
  /** The number with its unit. */
  read(value: number): string;
  /** What was typed: a number, null when emptied, or why it can't be one. */
  parse(text: string): number | null | { error: string };
  onCommit(value: number | null): Promise<void>;
  step?: NumberStep & { lessLabel: string; moreLabel: string };
};

/** A stored number that never comes back the same is the one to show. */
const READ_BACK_MS = 2000;

/**
 * A number read with its unit and typed in the same place (028 FR-006): saved on leaving, never
 * per digit. One that isn't a number, or out of range, gives the previous one back and says why.
 * − and + act at once, on the number just typed too.
 */
export function DirectNumber({
  field,
  name,
  value,
  read,
  parse,
  onCommit,
  step,
}: DirectNumberProps): ReactNode {
  const messageId = useId();
  /** Saved, but not read back from the device yet: the old number must not flash. */
  const [ahead, setAhead] = useState<{ to: number | null } | null>(null);
  const [stepFailed, setStepFailed] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const shown = ahead !== null ? ahead.to : value;

  // The callbacks outlive a render: two quick taps on « + » add two.
  const latest = useRef({ value, shown });
  latest.current = { value, shown };
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  /** One at a time, in the order of the taps. */
  const commit = async (next: number | null): Promise<void> => {
    latest.current.shown = next;
    setAhead({ to: next });
    setStepFailed(null);
    // At once when nothing is being saved: a page that closes has no time to wait.
    const saved = waiting.current === 0 ? onCommit(next) : queue.current.then(() => onCommit(next));
    waiting.current += 1;
    queue.current = saved.catch(() => undefined);
    try {
      await saved;
      setSaid(next === null ? "" : read(next));
      setAhead((now) => now && { ...now });
    } catch (error) {
      setAhead(null);
      throw error;
    } finally {
      waiting.current -= 1;
    }
  };

  // Between two quick taps, the first one may be read back: the last one stays on screen.
  useEffect(() => {
    if (ahead === null) return;
    if (value === ahead.to && waiting.current === 0) return setAhead(null);
    const timer = setTimeout(() => {
      if (waiting.current === 0) setAhead(null);
    }, READ_BACK_MS);
    return () => clearTimeout(timer);
  }, [ahead, value]);

  const typed = useTypedField({
    field,
    stored: numberText(shown),
    copies: false,
    refused: "give_back",
    refuse(text) {
      const next = parse(text);
      return next !== null && typeof next === "object" ? next.error : null;
    },
    async save(text) {
      const next = parse(text);
      if (next !== null && typeof next === "object") return null;
      if (next !== latest.current.shown) await commit(next);
      return null;
    },
  });
  const { open } = typed;

  if (!open && shown === null && typed.notice === null) return null;

  /** Leaving saves the number just typed, so the step goes from it. */
  const go = (way: "less" | "more") => {
    if (step === undefined) return;
    if (open) typed.leave("elsewhere");
    const next = stepFrom(latest.current.shown, value, step, way, parse);
    if (next === null) return;
    commit(next).catch((error: unknown) =>
      setStepFailed(t(error instanceof EditTargetGoneError ? "edit.gone" : "edit.failed")),
    );
  };
  const stepButton = (way: "less" | "more", label: string) => (
    <IconButton
      label={label}
      icon={
        way === "less" ? (
          <Minus className="size-5" strokeWidth={2} />
        ) : (
          <Plus className="size-5" strokeWidth={2} />
        )
      }
      variant="secondary"
      disabled={step === undefined || stepFrom(shown, value, step, way, parse) === null}
      onClick={() => go(way)}
      data-testid={`edit-${way}`}
    />
  );

  const text = shown === null ? "" : read(shown);
  /** Refused, with nothing to give back: the message alone. */
  const nothing = !open && shown === null && step === undefined;
  return (
    <div data-field={field} data-pattern="number" data-open={open ? "" : undefined}>
      {/* Wraps under large system text (200 %) rather than pushing « + » off screen. */}
      <div className={`flex flex-wrap items-center gap-2 ${nothing ? "hidden" : ""}`}>
        {step === undefined ? null : stepButton("less", step.lessLabel)}
        <div ref={typed.root} className="direct-edit" data-open={open ? "" : undefined}>
          {open ? (
            <div className="relative flex min-h-11 min-w-16 items-center">
              {/* Keeps the room of what is read, so − and + stay under the finger. */}
              <span aria-hidden className="invisible font-semibold tabular-nums">
                {text}
              </span>
              <input
                {...inputProps(typed, messageId)}
                className="absolute inset-0 w-full rounded bg-transparent text-base font-semibold text-encre tabular-nums outline-2 outline-offset-2 outline-plume"
                inputMode="decimal"
                enterKeyHint="done"
                aria-label={fieldLabel(name)}
                value={typed.text}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => typed.type(event.currentTarget.value)}
                onKeyDown={(event) => typed.onKeyDown(event)}
              />
            </div>
          ) : (
            <>
              <ReadGround onOpen={typed.openHere} className="min-w-11">
                <span className="font-semibold tabular-nums">{text}</span>
              </ReadGround>
              <FieldButton name={name} value={text} onOpen={typed.openHere} />
            </>
          )}
        </div>
        {step === undefined ? null : stepButton("more", step.moreLabel)}
      </div>
      <FieldMessage id={messageId} typed={typed} />
      {stepFailed === null ? null : (
        <p role="alert" className="pt-1 text-sm font-medium text-erreur">
          {stepFailed}
        </p>
      )}
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}
