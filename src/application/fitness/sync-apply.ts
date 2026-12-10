import {
  fitnessSessionTemplateToWire,
  mergeFitnessSessionTemplate,
  wireToFitnessSessionTemplate,
  type FitnessSessionTemplate,
  type FitnessSessionTemplateWire,
} from "@/domain/fitness/session-template";
import {
  fitnessScheduledSessionToWire,
  mergeFitnessScheduledSession,
  wireToFitnessScheduledSession,
  type FitnessScheduledSession,
  type FitnessScheduledSessionWire,
} from "@/domain/fitness/scheduled-session";
import {
  fitnessSkipRecordToWire,
  fitnessUserSettingsToWire,
  fitnessWorkoutLogToWire,
  mergeFitnessSkipRecord,
  mergeFitnessUserSettings,
  mergeFitnessWorkoutLog,
  wireToFitnessSkipRecord,
  wireToFitnessUserSettings,
  wireToFitnessWorkoutLog,
  type FitnessSkipRecord,
  type FitnessSkipRecordWire,
  type FitnessUserSettings,
  type FitnessUserSettingsWire,
  type FitnessWorkoutLog,
  type FitnessWorkoutLogWire,
} from "@/domain/fitness/workout-log";
import { hasFieldsNewerThan } from "@/domain/fitness/merge-lww";
import type { FitnessSessionTemplateRepository } from "@/application/ports/fitness-session-template-repository";
import type { FitnessScheduledSessionRepository } from "@/application/ports/fitness-scheduled-session-repository";
import type { FitnessSkipRepository } from "@/application/ports/fitness-skip-repository";
import type { FitnessSettingsRepository } from "@/application/ports/fitness-settings-repository";
import type { FitnessWorkoutRepository } from "@/application/ports/fitness-workout-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";

export type FitnessSyncPayload = {
  sessionTemplates: FitnessSessionTemplateWire[];
  scheduledSessions: FitnessScheduledSessionWire[];
  workoutLogs: FitnessWorkoutLogWire[];
  skipRecords: FitnessSkipRecordWire[];
  settings: FitnessUserSettingsWire[];
};

export type FitnessSyncApply = {
  /**
   * Writes server rows locally. A row edited here since it was last pushed keeps those edits:
   * it is merged field by field with the server row and stays queued for the next push.
   */
  applyRemote(payload: FitnessSyncPayload): Promise<void>;
  /**
   * Writes the push answer and dequeues the rows the server now holds in full. A row edited
   * again while the push was on the wire is merged with the answer and stays queued.
   */
  applyPushed(sent: FitnessSyncPayload, answer: FitnessSyncPayload): Promise<void>;
  collectPushPayload(): Promise<FitnessSyncPayload>;
};

type Wire = { id: string; fields_updated_at: Record<string, string> };

/** One synced table: its local store and how its rows map to the wire. */
type SyncedTable<T, W extends Wire> = RemoteRowStore<T> & {
  get(id: string): Promise<T | undefined>;
  toWire(row: T): W;
  fromWire(wire: W): T;
  merge(local: W, remote: W): W;
};

/**
 * Writes one server row in the transaction that reads the local row. A local row holding a field
 * the server lacks is merged with it and stays queued; otherwise the server row replaces it and
 * leaves the outbox, since the server holds every local field.
 */
function applyRow<T, W extends Wire>(table: SyncedTable<T, W>, wire: W): Promise<void> {
  return table.resolveRemote(wire.id, (local) => {
    if (local !== undefined) {
      const localWire = table.toWire(local);
      if (hasFieldsNewerThan(localWire, wire)) {
        return { row: table.fromWire(table.merge(localWire, wire)), queued: true };
      }
    }
    return { row: table.fromWire(wire), queued: false };
  });
}

async function applyRows<T, W extends Wire>(table: SyncedTable<T, W>, wires: W[]): Promise<void> {
  for (const wire of wires) await applyRow(table, wire);
}

/** The answer to a push; a pushed row it leaves out is held by the server as it was sent. */
function applyPushedRows<T, W extends Wire>(
  table: SyncedTable<T, W>,
  sent: W[],
  answer: W[],
): Promise<void> {
  const answered = new Set(answer.map((wire) => wire.id));
  return applyRows(table, [...answer, ...sent.filter((row) => !answered.has(row.id))]);
}

async function collect<T, W extends Wire>(
  table: SyncedTable<T, W>,
  outbox: () => Promise<string[]>,
): Promise<W[]> {
  const ids = await outbox();
  const rows = await Promise.all(ids.map((id) => table.get(id)));
  return rows
    .filter((row): row is NonNullable<typeof row> => row !== undefined)
    .map((row) => table.toWire(row));
}

export function createFitnessSyncApply(deps: {
  templates: FitnessSessionTemplateRepository & RemoteRowStore<FitnessSessionTemplate>;
  scheduled: FitnessScheduledSessionRepository & RemoteRowStore<FitnessScheduledSession>;
  workouts: FitnessWorkoutRepository & RemoteRowStore<FitnessWorkoutLog>;
  skips: FitnessSkipRepository & RemoteRowStore<FitnessSkipRecord>;
  settings: FitnessSettingsRepository & RemoteRowStore<FitnessUserSettings>;
}): FitnessSyncApply {
  const templates: SyncedTable<
    ReturnType<typeof wireToFitnessSessionTemplate>,
    FitnessSessionTemplateWire
  > = {
    get: (id) => deps.templates.get(id),
    resolveRemote: (id, resolve) => deps.templates.resolveRemote(id, resolve),
    toWire: (row) => fitnessSessionTemplateToWire(row),
    fromWire: wireToFitnessSessionTemplate,
    merge: mergeFitnessSessionTemplate,
  };
  const scheduled: SyncedTable<
    ReturnType<typeof wireToFitnessScheduledSession>,
    FitnessScheduledSessionWire
  > = {
    get: (id) => deps.scheduled.get(id),
    resolveRemote: (id, resolve) => deps.scheduled.resolveRemote(id, resolve),
    toWire: (row) => fitnessScheduledSessionToWire(row),
    fromWire: wireToFitnessScheduledSession,
    merge: mergeFitnessScheduledSession,
  };
  const workouts: SyncedTable<ReturnType<typeof wireToFitnessWorkoutLog>, FitnessWorkoutLogWire> = {
    get: (id) => deps.workouts.get(id),
    resolveRemote: (id, resolve) => deps.workouts.resolveRemote(id, resolve),
    toWire: (row) => fitnessWorkoutLogToWire(row),
    fromWire: wireToFitnessWorkoutLog,
    merge: mergeFitnessWorkoutLog,
  };
  const skips: SyncedTable<ReturnType<typeof wireToFitnessSkipRecord>, FitnessSkipRecordWire> = {
    get: (id) => deps.skips.get(id),
    resolveRemote: (id, resolve) => deps.skips.resolveRemote(id, resolve),
    toWire: (row) => fitnessSkipRecordToWire(row),
    fromWire: wireToFitnessSkipRecord,
    merge: mergeFitnessSkipRecord,
  };
  // One settings row per account: the store reads it without an id.
  const settings: SyncedTable<
    ReturnType<typeof wireToFitnessUserSettings>,
    FitnessUserSettingsWire
  > = {
    get: async (id) => {
      const row = await deps.settings.get();
      return row?.id === id ? row : undefined;
    },
    resolveRemote: (id, resolve) => deps.settings.resolveRemote(id, resolve),
    toWire: (row) => fitnessUserSettingsToWire(row),
    fromWire: wireToFitnessUserSettings,
    merge: mergeFitnessUserSettings,
  };

  return {
    async applyRemote(payload) {
      await applyRows(templates, payload.sessionTemplates);
      await applyRows(scheduled, payload.scheduledSessions);
      await applyRows(workouts, payload.workoutLogs);
      await applyRows(skips, payload.skipRecords);
      await applyRows(settings, payload.settings);
    },

    async applyPushed(sent, answer) {
      await applyPushedRows(templates, sent.sessionTemplates, answer.sessionTemplates);
      await applyPushedRows(scheduled, sent.scheduledSessions, answer.scheduledSessions);
      await applyPushedRows(workouts, sent.workoutLogs, answer.workoutLogs);
      await applyPushedRows(skips, sent.skipRecords, answer.skipRecords);
      await applyPushedRows(settings, sent.settings, answer.settings);
    },

    async collectPushPayload() {
      const [sessionTemplates, scheduledSessions, workoutLogs, skipRecords] = await Promise.all([
        collect(templates, () => deps.templates.outbox()),
        collect(scheduled, () => deps.scheduled.outbox()),
        collect(workouts, () => deps.workouts.outbox()),
        collect(skips, () => deps.skips.outbox()),
      ]);
      // The settings row is read without an id: whatever the outbox key, push the one row.
      const settingsQueued = (await deps.settings.outbox()).length > 0;
      const settingsRow = settingsQueued ? await deps.settings.get() : undefined;
      return {
        sessionTemplates,
        scheduledSessions,
        workoutLogs,
        skipRecords,
        settings: settingsRow !== undefined ? [fitnessUserSettingsToWire(settingsRow)] : [],
      };
    },
  };
}
