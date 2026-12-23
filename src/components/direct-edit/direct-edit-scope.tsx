"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import type { AppliedEdit, FieldEdit, OwnerRef, UndoPlan } from "@/application/direct-edit/types";
import { useUndoDelete } from "@/components/UndoToast";
import { Toast } from "@/components/ui/Toast";
import { t } from "@/i18n";

import { useDirectEditBackend } from "./direct-edit-backend";
import { getOpenField, leaveOpenField } from "./open-field";

export type DirectEditHandle = {
  owner: OwnerRef;
  openField: string | null;
  /** Call it inside the gesture: it renders the field and gives it the focus before returning. */
  open(field: string, options?: { caret?: number; resumed?: string }): void;
  shut(field: string, options?: { focus?: boolean }): void;
  /**
   * Applies, then shows the toast. False when it failed (an alert was shown). A null message shows
   * no toast: the same button undoes it (FR-022).
   */
  save(edit: FieldEdit, message: string | null): Promise<boolean>;
  /** Applies without a toast: a sheet shows one when it closes, a page number none. */
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
};

const HandleContext = createContext<DirectEditHandle | null>(null);

/** For the components with a text session of their own; pages use the handle. */
export type FieldTools = {
  /** « Reprendre »: the words the open field starts with. */
  resumed: string | undefined;
  /** Applies, without a toast nor an alert: the session decides what to say. */
  applyEdit(edit: FieldEdit): Promise<AppliedEdit | null>;
  /** The toast, with a second line (« Ce texte avait aussi changé ailleurs. »). */
  tell(undo: UndoPlan, message: string, note?: string): void;
};
const ToolsContext = createContext<FieldTools | null>(null);

const FAILURE_MS = 5000;

/** How long an emptied field's « + » may take to show, before the next one takes the focus. */
const READ_BACK_MS = 500;

/** Return on a phone's keyboard also comes here: the button must not appear for it. */
export function giveFocusBack(button: HTMLElement): void {
  button.dataset.returned = "";
  const forget = () => {
    delete button.dataset.returned;
  };
  button.addEventListener("blur", forget, { once: true });
  button.focus({ preventScroll: true });
}

/** What `find` gives once the page shows it, or null after a moment. */
function appears(root: HTMLElement, find: () => HTMLElement | null): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    const done = (found: HTMLElement | null) => {
      observer.disconnect();
      clearTimeout(timer);
      resolve(found);
    };
    const observer = new MutationObserver(() => {
      const found = find();
      if (found !== null) done(found);
    });
    const timer = setTimeout(() => done(find()), READ_BACK_MS);
    observer.observe(root, { childList: true, subtree: true });
  });
}

type Opening = { field: string; resumed?: string };

/** A page, or the split panel: one owner, at most one field open, one way to save and undo. */
export function DirectEditScope({
  owner,
  onSaved,
  onApplying,
  children,
}: {
  owner: OwnerRef;
  /** Reads the page back. Awaited, so that a field closes on its new value. */
  onSaved?(): void | Promise<void>;
  /**
   * The scope of a sheet (FR-015): each write is given here, and none shows its toast. The sheet
   * shows one for all of them, once closed.
   */
  onApplying?(applying: Promise<UndoPlan | null>): void;
  children: ReactNode;
}): ReactNode {
  const backend = useDirectEditBackend();
  const toast = useUndoDelete();
  const [opening, setOpening] = useState<Opening | null>(null);
  const [failed, setFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Read by the callbacks, which outlive a render (a save ends after the page is gone).
  const latest = useRef({ backend, toast, onSaved, onApplying, opening });
  latest.current = { backend, toast, onSaved, onApplying, opening };

  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(() => setFailed(false), FAILURE_MS);
    return () => clearTimeout(timer);
  }, [failed]);

  const { kind, id } = owner;
  const { open, shut, save, apply, show, applyEdit } = useMemo(() => {
    const inField = (field: string, testId: string) =>
      rootRef.current?.querySelector<HTMLElement>(
        `[data-field="${CSS.escape(field)}"] [data-testid="${testId}"]`,
      ) ?? null;

    const focusInput = (field: string, caret?: number) => {
      const input = inField(field, "edit-input");
      if (input === null) return;
      input.focus({ preventScroll: true });
      if (input instanceof HTMLTextAreaElement) {
        const at = Math.min(caret ?? input.value.length, input.value.length);
        input.setSelectionRange(at, at);
      }
    };

    const show = (undo: UndoPlan, message: string, note?: string) => {
      if (latest.current.onApplying !== undefined) return;
      latest.current.toast.showChange({ message, undo, note });
    };

    const applyEdit = async (edit: FieldEdit): Promise<AppliedEdit | null> => {
      const applying = latest.current.backend.edits().then((edits) => edits.apply(edit));
      latest.current.onApplying?.(applying.then((written) => written?.undo ?? null));
      const applied = await applying;
      // Written: a page that can't be read back doesn't make it fail.
      if (applied !== null)
        await Promise.resolve(latest.current.onSaved?.()).catch(() => undefined);
      return applied;
    };
    const apply = async (edit: FieldEdit) => (await applyEdit(edit))?.undo ?? null;

    return {
      open(field: string, options: { caret?: number; resumed?: string } = {}) {
        // iOS opens the keyboard only when the focus is given in the gesture's own task: no
        // promise, no effect and no timer may come before `focusInput`.
        if (latest.current.opening?.field !== field) {
          if (getOpenField()?.stuck?.()) return;
          void leaveOpenField();
          flushSync(() => setOpening({ field, resumed: options.resumed }));
        }
        focusInput(field, options.caret);
      },
      shut(field: string, options: { focus?: boolean } = {}) {
        if (latest.current.opening?.field !== field) return;
        flushSync(() => setOpening(null));
        if (options.focus !== true) return;
        // The field is gone when it was emptied: its « + » takes the focus, or the next one.
        const own = () =>
          inField(field, "edit-open") ??
          rootRef.current?.querySelector<HTMLElement>(`[data-add="${CSS.escape(field)}"]`) ??
          null;
        const back = own();
        if (back !== null) giveFocusBack(back);
        else if (rootRef.current !== null) {
          // The « + » comes once the page has read the emptied value back.
          void appears(rootRef.current, own).then((late) => {
            const next = late ?? rootRef.current?.querySelector<HTMLElement>("[data-add]");
            if (next && document.activeElement === document.body) giveFocusBack(next);
          });
        }
      },
      applyEdit,
      apply,
      show,
      async save(edit: FieldEdit, message: string | null) {
        try {
          const undo = await apply(edit);
          if (undo !== null && message !== null) show(undo, message);
          setFailed(false);
          return true;
        } catch {
          setFailed(true);
          return false;
        }
      },
    };
  }, []);

  const openField = opening?.field ?? null;
  const handle = useMemo<DirectEditHandle>(
    () => ({ owner: { kind, id }, openField, open, shut, save, apply, show }),
    [kind, id, openField, open, shut, save, apply, show],
  );
  const resumed = opening?.resumed;
  const tools = useMemo<FieldTools>(
    () => ({ resumed, applyEdit, tell: show }),
    [resumed, applyEdit, show],
  );

  return (
    <HandleContext.Provider value={handle}>
      <ToolsContext.Provider value={tools}>
        <div ref={rootRef} className="contents">
          {children}
        </div>
        {failed ? (
          <div role="alert" data-testid="edit-failed">
            <Toast message={t("edit.failed")} />
          </div>
        ) : null}
      </ToolsContext.Provider>
    </HandleContext.Provider>
  );
}

export function useDirectEdit(): DirectEditHandle {
  const handle = useContext(HandleContext);
  if (handle === null) throw new Error("useDirectEdit must be used within DirectEditScope");
  return handle;
}

export function useFieldTools(): FieldTools {
  const tools = useContext(ToolsContext);
  if (tools === null) throw new Error("useFieldTools must be used within DirectEditScope");
  return tools;
}
