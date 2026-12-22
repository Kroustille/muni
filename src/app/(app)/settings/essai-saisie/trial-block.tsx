"use client";

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { Card } from "@/components/ui/Card";
import { t } from "@/i18n";

import { trialOwner, trialStore, type TrialId } from "./trial-store";

/** The keyboard's animation is over, and iOS has scrolled if it wanted to. */
const SETTLED_MS = 900;
const KEYBOARD_MIN_PX = 120;

export function useTrial() {
  return useSyncExternalStore(trialStore.subscribe, trialStore.get, trialStore.get);
}

/** One thing to try: what to do, the text, then what the page measured. */
export function TrialBlock({
  id,
  number,
  title,
  what,
  children,
}: {
  id: TrialId;
  number: number;
  title: string;
  what: string;
  children: ReactNode;
}) {
  const lines = useTrial().lines[id] ?? [];
  const lifted = useRef<{ at: number; read: { top: number; height: number } | null } | null>(null);

  const onPointerUp = (event: PointerEvent) => {
    const text = (event.target as Element).closest("[data-field]")?.querySelector("p, h2");
    const box = text?.getBoundingClientRect();
    lifted.current = {
      at: performance.now(),
      read: box ? { top: box.top, height: box.height } : null,
    };
  };

  const onFocus = (event: FocusEvent) => {
    const start = lifted.current;
    lifted.current = null;
    if (!(event.target instanceof HTMLTextAreaElement) || start === null) return;
    measure(id, event.target, start);
  };

  return (
    <Card as="section" aria-labelledby={`essai-${id}`} data-testid={`trial-${id}`}>
      <h2 id={`essai-${id}`} className="text-base">
        {t("edit.trial.block", { number, title })}
      </h2>
      <p className="mt-1 mb-4 text-sm text-sourdine">{what}</p>
      <div onPointerUpCapture={onPointerUp} onFocusCapture={onFocus}>
        <DirectEditScope owner={trialOwner(id)}>
          {children}
          <TrialWatch id={id} />
        </DirectEditScope>
      </div>
      <ul
        className="mt-4 flex min-h-20 flex-col gap-0.5 border-t border-trait pt-2 text-sm wrap-anywhere text-sourdine"
        data-testid={`trial-${id}-result`}
      >
        {lines.length === 0 ? <li>{t("edit.trial.nothingYet")}</li> : null}
        {lines.map((line, index) => (
          <li key={`${index}-${line}`} className={index === 0 ? "text-encre" : ""}>
            {line}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function measure(
  id: TrialId,
  input: HTMLTextAreaElement,
  start: { at: number; read: { top: number; height: number } | null },
): void {
  const cursorMs = Math.round(performance.now() - start.at);
  const viewport = window.visualViewport;
  const fullHeight = viewport?.height ?? window.innerHeight;
  let keyboardMs: number | null = null;
  const onResize = () => {
    if (keyboardMs === null && fullHeight - (viewport?.height ?? 0) > KEYBOARD_MIN_PX)
      keyboardMs = Math.round(performance.now() - start.at);
  };
  viewport?.addEventListener("resize", onResize);
  setTimeout(() => {
    viewport?.removeEventListener("resize", onResize);
    if (!input.isConnected) return;
    const box = input.getBoundingClientRect();
    const moved = start.read
      ? Math.round(box.top - (viewport?.offsetTop ?? 0) - start.read.top)
      : 0;
    const read = input.parentElement?.querySelector("p, h2")?.getBoundingClientRect();
    const grown = start.read && read ? Math.round(read.height - start.read.height) : 0;
    trialStore.say(
      id,
      [
        t("edit.trial.cursor", { ms: cursorMs, word: wordAt(input) }),
        keyboardMs === null
          ? t("edit.trial.noKeyboard")
          : t("edit.trial.keyboard", { ms: keyboardMs }),
        t("edit.trial.moved", { px: moved, grown }),
        t("edit.trial.zoom", { zoom: Math.round((viewport?.scale ?? 1) * 100) }),
      ].join(" · "),
    );
  }, SETTLED_MS);
}

/** The word under the cursor, to compare with the one touched. */
function wordAt({ value, selectionStart }: HTMLTextAreaElement): string {
  const before = /\S*$/u.exec(value.slice(0, selectionStart))?.[0] ?? "";
  const after = /^\S*/u.exec(value.slice(selectionStart))?.[0] ?? "";
  const word = before + after;
  return word.length > 30 ? `${word.slice(0, 30)}…` : word || "…";
}

/** Says « Enregistré » or « Rien changé » once a text has folded. */
function TrialWatch({ id }: { id: TrialId }) {
  const { openField } = useDirectEdit();
  const opened = useRef<{ saves: number } | null>(null);
  useEffect(() => {
    if (openField !== null) {
      opened.current ??= { saves: trialStore.get().saves };
      return;
    }
    if (opened.current === null) return;
    const saved = trialStore.get().saves > opened.current.saves;
    opened.current = null;
    trialStore.say(id, t(saved ? "edit.trial.saved" : "edit.trial.unchanged"));
  }, [id, openField]);
  return null;
}

export function TrialTitle({ id }: { id: TrialId }) {
  const owner = trialOwner(id);
  const { title } = useTrial().rows[owner.id];
  return (
    <DirectText
      field="title"
      name={t("edit.trial.name.title")}
      as="h2"
      value={title}
      rules={TEXT_RULES.souvenir.title}
      className="text-2xl leading-[1.1] font-extrabold tracking-[-0.01em]"
      edit={(value) => ({ owner, change: () => ({ title: value ?? "" }) })}
      messages={{
        changed: t("edit.trial.titleChanged"),
        tooLong: t("memories.error.titleTooLong"),
      }}
    />
  );
}

export function TrialBody({ id }: { id: TrialId }) {
  const owner = trialOwner(id);
  const { body } = useTrial().rows[owner.id];
  return (
    <DirectText
      field="body"
      name={t("edit.trial.name.body")}
      value={body}
      rules={TEXT_RULES.souvenir.body}
      className="font-voice text-[1.0625rem] leading-[1.45]"
      edit={(value) => ({ owner, change: () => ({ body: value }) })}
      messages={{
        changed: t("edit.trial.bodyChanged"),
        added: t("edit.trial.bodyAdded"),
        removed: t("edit.trial.bodyRemoved"),
        tooLong: t("memories.error.bodyTooLong"),
      }}
      frame={(text) => <div className="border-l-3 border-souvenir pl-3">{text}</div>}
    />
  );
}
