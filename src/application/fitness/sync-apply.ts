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
import type { FitnessSessionTemplateRepository } from "@/application/ports/fitness-session-template-repository";
import type { FitnessScheduledSessionRepository } from "@/application/ports/fitness-scheduled-session-repository";
import type { FitnessSkipRepository } from "@/application/ports/fitness-skip-repository";
import type { FitnessSettingsRepository } from "@/application/ports/fitness-settings-repository";
import type { FitnessWorkoutRepository } from "@/application/ports/fitness-workout-repository";
import type { RemoteRowStore } from "@/application/ports/remote-row-store";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
} from "@/application/sync/remote-rows";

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
      await applyRemoteRows(templates, payload.sessionTemplates);
      await applyRemoteRows(scheduled, payload.scheduledSessions);
      await applyRemoteRows(workouts, payload.workoutLogs);
      await applyRemoteRows(skips, payload.skipRecords);
      await applyRemoteRows(settings, payload.settings);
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
        collectQueuedRows(templates, () => deps.templates.outbox()),
        collectQueuedRows(scheduled, () => deps.scheduled.outbox()),
        collectQueuedRows(workouts, () => deps.workouts.outbox()),
        collectQueuedRows(skips, () => deps.skips.outbox()),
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
