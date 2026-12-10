import type { FitnessSessionTemplateWire } from "@/domain/fitness/session-template";
import type { FitnessScheduledSessionWire } from "@/domain/fitness/scheduled-session";
import type {
  FitnessSkipRecordWire,
  FitnessUserSettingsWire,
  FitnessWorkoutLogWire,
} from "@/domain/fitness/workout-log";

export type FitnessPullResult = {
  sessionTemplates: FitnessSessionTemplateWire[];
  scheduledSessions: FitnessScheduledSessionWire[];
  workoutLogs: FitnessWorkoutLogWire[];
  skipRecords: FitnessSkipRecordWire[];
  settings: FitnessUserSettingsWire[];
  cursor: string;
  /** A table filled its page: pull again from `cursor` (absent from older servers). */
  hasMore?: boolean;
};

/** A row read on the server with the time it was last written there (the pull cursor). */
export type ServerStamped<T> = T & { serverUpdatedAt: string };

export type FitnessRemoteStore = {
  push(body: {
    sessionTemplates: FitnessSessionTemplateWire[];
    scheduledSessions: FitnessScheduledSessionWire[];
    workoutLogs: FitnessWorkoutLogWire[];
    skipRecords: FitnessSkipRecordWire[];
    settings: FitnessUserSettingsWire[];
  }): Promise<FitnessPullResult>;
  pull(since: string | null, limit: number): Promise<FitnessPullResult>;
};
