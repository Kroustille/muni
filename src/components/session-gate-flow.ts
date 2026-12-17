import type { LocalOpenResult, OpenResult } from "@/application/session";

/** 023 D5: a launch that waits for the server shows the waiting screen past this, never before. */
export const OPENING_SCREEN_DELAY_MS = 300;

export type OpenSessionDeps = {
  openLocal(): Promise<LocalOpenResult>;
  confirm(): Promise<OpenResult>;
  startSync(): Promise<void>;
  /** Shows the app, with the re-auth banner or without it. */
  show(reauthRequired: boolean): void;
  toSignIn(): void;
  /** The gate went away: nothing more to do. */
  stopped(): boolean;
};

/**
 * 023 US1, the launch: a device that holds the account shows its data at once, then checks the
 * session in the background. A first sign-in, or the open right after one, waits for the check.
 * Sync starts only once the check answered or failed (FR-003): until then, local writes wait in
 * their outboxes, as offline ones do.
 */
export async function openSession(deps: OpenSessionDeps): Promise<void> {
  const local = await deps.openLocal();
  if (deps.stopped()) return;
  if (local.status === "local") deps.show(false);

  const result = await deps.confirm();
  if (deps.stopped()) return;
  if (result.status === "sign-in-required") {
    deps.toSignIn();
    return;
  }
  // Another account signed in: the device is being wiped and reloads, never synced.
  if (result.status === "restarting") return;
  await deps.startSync();
  deps.show(result.reauthRequired);
}
