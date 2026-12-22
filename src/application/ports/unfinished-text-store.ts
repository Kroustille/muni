import type { FieldRef } from "@/application/direct-edit/types";

/** The words being typed, kept on the device until they are saved. */
export type UnfinishedText = FieldRef & {
  tab: string;
  text: string;
  /** Fingerprint of the stored text the typing started from. */
  from: string;
  at: number;
  refused: boolean;
};

/** Synchronous on purpose (028 D4): a page being closed has no time to wait. */
export interface UnfinishedTextStore {
  write(copy: UnfinishedText): void;
  remove(ref: FieldRef, tab: string): void;
  list(): UnfinishedText[];
  /** Refuses any later write: nothing may come back after a sign-out. */
  close(): void;
}

export interface TabPresence {
  readonly id: string;
  hold(): void;
  release(): void;
  /** Tabs with a text open; null when the browser can't tell. */
  open(): Promise<ReadonlySet<string> | null>;
}
