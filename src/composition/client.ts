import { createPlatformBrowserBarcodeScanner } from "../adapters/browser/barcode-scanner";
import { createCameraBarcodeFrameSource } from "../adapters/browser/camera-barcode-frame-source";
import { createBrowserConnectivity } from "../adapters/browser/connectivity";
import { createTabPresence } from "../adapters/browser/tab-presence";
import { createBrowserUnfinishedTextStore } from "../adapters/browser/unfinished-text-store";
import { createBrowserLocalDataWiper } from "../adapters/browser/local-data-wiper";
import type {
  BarcodeCameraControls,
  BarcodeCameraState,
  BarcodeScanner,
} from "../application/ports/barcode-scanner";
import { createHttpAuthGateway } from "../adapters/http/auth-gateway";
import { createHttpRemoteStore } from "../adapters/http/remote-store";
import { createUuidIdGenerator } from "../adapters/browser/id-generator";
import { openMuniDb, type MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "../adapters/indexeddb/item-repository";
import { createIndexedDbPendingWriteCounter } from "../adapters/indexeddb/pending-write-counter";
import { createIndexedDbPullCursorReset } from "../adapters/indexeddb/pull-cursor-reset";
import { wireClientQuoteSync } from "./client-quote-sync";
import { wireClientCookbookSync } from "./client-cookbook-sync";
import { wireClientFitnessSync } from "./client-fitness-sync";
import { wireClientSuggestions } from "./client-suggestions";
import { wireClientMusicPracticeSync } from "./client-music-practice-sync";
import { wireClientPlantsGardenSync } from "./client-plants-garden-sync";
import { wireClientMemoriesGrowthSync } from "./client-memories-growth-sync";
import { wireClientCodeProjects } from "./client-code-projects";
import { wireClientPeoplePlaces, type ClientPeoplePlacesBundle } from "./client-people-places";
import { wireClientDirectEdits } from "./client-direct-edits";
import { wireClientReadingDays } from "./client-reading-days";
import type { ReadingDayUseCases } from "../application/reading-days/reading-day-use-cases";
import type { ReadingDaysQuery } from "../application/reading-days/reading-days-query";
import type { PeoplePlacesUseCases } from "../application/people-places/people-places-use-cases";
import type { CodeProjectUseCases } from "../application/code-projects/project-use-cases";
import type { CodeProgressUseCases } from "../application/code-projects/progress-use-cases";
import { wireClientMemoriesResurfacing } from "./client-memories-resurfacing";
import { wireClientGoals } from "./client-goals";
import { wireClientAchievements } from "./client-achievements";
import type { AchievementTriggers } from "../application/memories-growth/achievement-triggers";
import type { GoalReachedEvents } from "../application/memories-growth/goal-reached-events";
import type { AchievementUseCases } from "../application/memories-growth/achievement-use-cases";
import { souvenirLinkActionsFrom } from "../application/links/souvenir-link-actions";
import { wireClientLinks, type ClientLinksBundle } from "./client-links";
import {
  runWithoutCelebrations,
  wireClientCelebrations,
  wireCompositionCelebrations,
} from "./client-celebrations";
import { getUndoHandoff } from "./client-undo-handoff";
import type { CookbookUseCases } from "../application/cookbooks/cookbook-use-cases";
import {
  createSyncRunner,
  crossGroupReferences,
  outboxHasWrites,
  runSyncEngines,
  type PausableSyncEngine,
} from "./sync-run";
import type { FitnessScheduleUseCases } from "../application/fitness/schedule";
import type { FitnessSessionTemplateUseCases } from "../application/fitness/session-template";
import type { FitnessWorkoutUseCases } from "../application/fitness/workout";
import type { FitnessUserSettings } from "../domain/fitness/workout-log";
import type { FitnessSettingsPatch } from "../application/fitness/settings";
import type { ExerciseCatalogUseCases } from "../application/fitness/exercise-catalog";
import type { FitnessProgressionUseCases } from "../application/fitness/progression";
import type { MusicCompositionUseCases } from "../application/music-practice/composition";
import type { CompositionSessionUseCases } from "../application/music-practice/composition-session";
import type { DjSetUseCases } from "../application/music-practice/dj-set";
import type { PracticeInstrumentUseCases } from "../application/music-practice/instrument";
import type { PracticeExerciseUseCases } from "../application/music-practice/exercise";
import type { PracticePlanUseCases } from "../application/music-practice/plan";
import type { PracticeLogUseCases } from "../application/music-practice/practice-log";
import type { LearningPieceUseCases } from "../application/music-practice/learning-piece";
import type { PlantUseCases } from "../application/plants-garden/plant-use-cases";
import type { RecordCareEventUseCases } from "../application/plants-garden/record-care-event";
import type { CultureUseCases } from "../application/plants-garden/culture-use-cases";
import type { CareProfileUseCases } from "../application/plants-garden/care-profile";
import type { BookQuoteUseCases } from "../application/books/book-quotes";
import type { MovieQuoteUseCases } from "../application/movies/movie-quotes";
import {
  createReadingSettings,
  type ReadingSettingsUseCases,
} from "../application/books/reading-settings";
import { createItemUseCases, type ItemUseCases } from "../application/items";
import { createIndexedDbReadingGoalRepository } from "../adapters/indexeddb/reading-goal-repository";
import { createSearchUseCase, type SearchUseCase } from "../application/search";
import type { AuthGateway } from "../application/ports/auth-gateway";
import type { Unsubscribe } from "../application/ports/item-repository";
import { createSessionUseCases, type SessionUseCases } from "../application/session";
import { createSyncEngine } from "../application/sync/engine";
import { createMissedRowsRepair } from "../application/sync/missed-rows-repair";
import { createSyncScheduler } from "../application/sync/scheduler";
import type { SuggestionsUseCases } from "../application/suggestions/use-cases";
import type { SouvenirUseCases } from "../application/memories-growth/souvenir-use-cases";
import type { ResolvedSouvenirLink } from "../application/memories-growth/souvenir-links";
import type { LifeLedgerUseCases } from "../application/memories-growth/life-ledger";
import type { TimelineUseCases } from "../application/memories-growth/timeline";
import type { OnThisDayUseCases } from "../application/memories-growth/on-this-day";
import type { GoalUseCases } from "../application/memories-growth/goal-use-cases";
import {
  createMemoriesHighlightsQuery,
  type MemoriesHighlightsQuery,
} from "../application/memories-growth/highlights";
import type { SouvenirLink } from "../domain/souvenir";
import {
  createShoppingUnitChoices,
  type ShoppingUnitChoices,
} from "../application/shopping/shopping-unit-choices";
import { createQuickAdd, type QuickAddUseCases } from "../application/quick-add/quick-add";
import { createIdeaUseCases, type IdeaUseCases } from "../application/ideas/idea-use-cases";
import {
  createProjectIdeaUseCases,
  type ProjectIdeaUseCases,
} from "../application/project-ideas/project-idea-use-cases";
import { createHttpQuickAddCatalog } from "../application/quick-add/quick-add-catalog";
import { createShoppingAdd, type ShoppingAddUseCases } from "../application/shopping/shopping-add";
import type { DirectEdits } from "../application/direct-edit/direct-edits";
import { createEditHint, type EditHint } from "../application/direct-edit/edit-hint";
import { EDIT_HINT_STORAGE_KEY } from "../application/direct-edit/hint-key";
import {
  createUnfinishedTexts,
  type UnfinishedTexts,
} from "../application/direct-edit/unfinished-texts";
import { THEME_STORAGE_KEY } from "../components/theme/theme-preference";
import { createHttpWishlistShareGateway } from "../adapters/http/wishlist-share-gateway";
import { createBrowserLinkSharer } from "../adapters/browser/link-sharer";
import {
  createWishlistShareClient,
  type WishlistShareClient,
} from "../application/wishlist/wishlist-share-client";

export const MUNI_DB_NAME = "muni";
const SYNC_PULL_LIMIT = 100;

export type SyncStatusState = "idle" | "syncing" | "offline" | "paused";

export type ClientContext = {
  itemUseCases: ItemUseCases;
  bookQuoteUseCases: BookQuoteUseCases;
  movieQuoteUseCases: MovieQuoteUseCases;
  readingSettingsUseCases: ReadingSettingsUseCases;
  fitnessSessionTemplateUseCases: FitnessSessionTemplateUseCases;
  fitnessScheduleUseCases: FitnessScheduleUseCases;
  fitnessWorkoutUseCases: FitnessWorkoutUseCases;
  cookbookUseCases: CookbookUseCases;
  getFitnessUserSettings(): Promise<FitnessUserSettings | undefined>;
  upsertFitnessUserSettings(settings: FitnessUserSettings): Promise<FitnessUserSettings>;
  updateFitnessUserSettings(patch: FitnessSettingsPatch): Promise<FitnessUserSettings>;
  musicCompositionUseCases: MusicCompositionUseCases;
  compositionSessionUseCases: CompositionSessionUseCases;
  djSetUseCases: DjSetUseCases;
  practiceInstrumentUseCases: PracticeInstrumentUseCases;
  practiceExerciseUseCases: PracticeExerciseUseCases;
  practicePlanUseCases: PracticePlanUseCases;
  practiceLogUseCases: PracticeLogUseCases;
  learningPieceUseCases: LearningPieceUseCases;
  plantUseCases: PlantUseCases;
  recordCareEventUseCases: RecordCareEventUseCases;
  cultureUseCases: CultureUseCases;
  careProfileUseCases: CareProfileUseCases;
  ensureFitnessCatalogSeeded(): Promise<void>;
  fitnessExerciseCatalogUseCases: ExerciseCatalogUseCases;
  fitnessProgressionUseCases: FitnessProgressionUseCases;
  searchUseCase: SearchUseCase;
  sessionUseCases: SessionUseCases;
  suggestionsUseCases: SuggestionsUseCases;
  souvenirUseCases: SouvenirUseCases;
  resolveSouvenirLinks(links: readonly SouvenirLink[]): Promise<ResolvedSouvenirLink[]>;
  /** Fil de vie (015 US2) and Ce jour-là (015 US4), derived from local data. */
  timelineUseCases: TimelineUseCases;
  lifeLedger: LifeLedgerUseCases;
  onThisDayUseCases: OnThisDayUseCases;
  /** Objectifs (015 US3): goals, check-ins, reflections and the 002/003 year goals. */
  goalUseCases: GoalUseCases;
  /** Réalisations (015 US5): list, detail, manual form. */
  achievementUseCases: AchievementUseCases;
  /** Récap « Moments forts » (015 US6). */
  memoriesHighlightsQuery: MemoriesHighlightsQuery;
  quickAddUseCases: QuickAddUseCases;
  /** 025: quick add's « Ajouter aux courses » — reading, merge, revive and undo. */
  shoppingAdd: ShoppingAddUseCases;
  /** 025 US4: the fiche's quantity edits. */
  shoppingUnitChoices: ShoppingUnitChoices;
  /** Idées (021): capture, text, state and resurfacing writes, through the UI item use cases. */
  ideaUseCases: IdeaUseCases;
  /** Idées de projet (024): a code project's ordered ideas, their realization and their days. */
  projectIdeaUseCases: ProjectIdeaUseCases;
  authGateway: AuthGateway;
  subscribeSyncStatus(listener: (state: SyncStatusState) => void): Unsubscribe;
  /** Liés (016 US6): link view, LinkPicker search and the souvenir link write port. */
  links: ClientLinksBundle;
  /** Projets de code (020): projects and their one-per-day progress. */
  codeProjectUseCases: CodeProjectUseCases;
  codeProgressUseCases: CodeProgressUseCases;
  /** Jours de lecture (026): the gestures, what was read when, and the days of `/books/insights`. */
  readingDayUseCases: ReadingDayUseCases;
  readingDaysQuery: ReadingDaysQuery;
  readingInsightDays: () => Promise<Set<string>>;
  /** Personnes & lieux (017): writes sync in the background. */
  peoplePlacesUseCases: PeoplePlacesUseCases;
  /** 017: « Fusionner » people or places. */
  peopleMergeActions: ClientPeoplePlacesBundle["peopleMergeActions"];
  /** 028: every change made in a page, with what « Annuler » puts back. */
  directEdits: DirectEdits;
  /** Livres envies (018): the share link (online, nothing stored) and its offline preview. */
  wishlistShareClient: WishlistShareClient;
};

let clientContext: Promise<ClientContext> | undefined;
let syncStatus: SyncStatusState = "idle";
const syncStatusListeners = new Set<(state: SyncStatusState) => void>();
let syncScheduler: ReturnType<typeof createSyncScheduler> | undefined;
let syncEngine: ReturnType<typeof createSyncEngine> | undefined;
let bookQuotesSyncEngine: PausableSyncEngine | undefined;
let movieQuotesSyncEngine: PausableSyncEngine | undefined;
let fitnessSyncEngine: PausableSyncEngine | undefined;
let cookbookSyncEngine: PausableSyncEngine | undefined;
let musicPracticeSyncEngine: PausableSyncEngine | undefined;
let plantsGardenSyncEngine: PausableSyncEngine | undefined;
let memoriesGrowthSyncEngine: PausableSyncEngine | undefined;
let codeProjectsSyncEngine: PausableSyncEngine | undefined;
let peoplePlacesSyncEngine: PausableSyncEngine | undefined;
let readingDaysSyncEngine: PausableSyncEngine | undefined;
let syncStarted = false;
/** 028: held while « Annuler » is offered, and goals told apart from it. */
let sessionAchievements: AchievementTriggers | undefined;
let sessionGoalEvents: GoalReachedEvents | undefined;

function publishSyncStatus(next: SyncStatusState): void {
  if (syncStatus === next) return;
  syncStatus = next;
  for (const listener of syncStatusListeners) listener(syncStatus);
}

function wrapLocalWrites(items: ItemUseCases, onLocalWrite: () => void): ItemUseCases {
  const after =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const result = await fn(...args);
      onLocalWrite();
      return result;
    };
  return {
    ...items,
    createItem: after(items.createItem),
    updateItem: after(items.updateItem),
    editItem: after(items.editItem),
    createRecipe: after(items.createRecipe),
    updateRecipe: after(items.updateRecipe),
    deleteItem: after(items.deleteItem),
    restoreItem: after(items.restoreItem),
    upsertBookFromCatalog: after(items.upsertBookFromCatalog),
    upsertMovieFromCatalog: after(items.upsertMovieFromCatalog),
    upsertMusicArtistFromCatalog: after(items.upsertMusicArtistFromCatalog),
    upsertMusicTrackFromCatalog: after(items.upsertMusicTrackFromCatalog),
  };
}

function webStorage(name: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return typeof window === "undefined" ? null : window[name];
  } catch {
    return null;
  }
}

let unfinishedTexts: UnfinishedTexts | undefined;

/**
 * 028: the words being typed, kept on the device until saved. Needs no IndexedDB; safe during
 * server rendering, where nothing is kept.
 */
export function getUnfinishedTexts(): UnfinishedTexts {
  unfinishedTexts ??= createUnfinishedTexts({
    store: createBrowserUnfinishedTextStore(() => webStorage("localStorage")),
    presence: createTabPresence({
      id: crypto.randomUUID(),
      locks: typeof navigator === "undefined" ? undefined : navigator.locks,
    }),
    now: () => Date.now(),
  });
  return unfinishedTexts;
}

let editHint: EditHint | undefined;

/** 028: « Touche un texte pour le modifier. », until the owner knows. */
export function getEditHint(): EditHint {
  editHint ??= createEditHint(() => webStorage("localStorage"));
  return editHint;
}

/** Sign-out and account switches leave no account data on the device (shared devices). */
function createLocalDataWiper(db: MuniDb) {
  return createBrowserLocalDataWiper({
    databaseNames: [MUNI_DB_NAME],
    // Background sync stops only once the wipe is decided (sign-out flushes through it first).
    closeConnections: () => {
      stopClientSync();
      // The page leaves after the wipe: its « Annuler » must not write to the storage again.
      getUndoHandoff().close();
      // Nothing typed may come back after the wipe (028).
      getUnfinishedTexts().close();
      db.close();
    },
    indexedDB: typeof indexedDB === "undefined" ? undefined : indexedDB,
    // Includes the service worker runtime caches ("apis", pages) and covers (016 FR-039).
    caches: typeof caches === "undefined" ? undefined : caches,
    localStorage: webStorage("localStorage"),
    sessionStorage: webStorage("sessionStorage"),
    keepLocalStorageKeys: [THEME_STORAGE_KEY, EDIT_HINT_STORAGE_KEY],
    restart: (then) => {
      if (then === "sign-in") window.location.replace("/sign-in");
      else window.location.reload();
    },
  });
}

function buildClientContext(): Promise<ClientContext> {
  let openedDb: MuniDb | undefined;
  return openMuniDb(MUNI_DB_NAME, {
    // Another tab signed out (database deletion) or upgraded: close, then start over.
    blocking: (_currentVersion, blockedVersion) => {
      // Deleted: no copy of the words typed here may follow the wipe (028). Upgraded: the copy
      // is written now, and the page finds it after its reload.
      if (blockedVersion === null) getUnfinishedTexts().close();
      else getUnfinishedTexts().flush();
      getUndoHandoff().close();
      openedDb?.close();
      window.location.reload();
    },
  }).then(async (db) => {
    openedDb = db;
    const repository = createIndexedDbItemRepository(db);
    const connectivity = createBrowserConnectivity();
    const remote = createHttpRemoteStore({
      fetch: globalThis.fetch.bind(globalThis),
      baseUrl: "",
    });
    const authGateway = createHttpAuthGateway({
      fetch: globalThis.fetch.bind(globalThis),
      baseUrl: "",
      navigate: (url) => {
        window.location.assign(url);
      },
    });

    syncStatus = connectivity.isOnline() ? "idle" : "offline";

    const idGenerator = createUuidIdGenerator();
    const nowMs = () => Date.now();

    let goalsLocalWrite: (() => void) | undefined;
    const scheduleSync = () => syncScheduler?.notifyLocalWrite();
    // 015 T1562: a local write may cross a réalisation threshold (wired below).
    let achievementTriggers: AchievementTriggers | undefined;
    const notifyLocalWrite = () => {
      scheduleSync();
      // 015 US3: the next goal evaluation speaks for this local write (celebrations).
      goalsLocalWrite?.();
      achievementTriggers?.localWrite();
    };

    const readingDays = wireClientReadingDays({
      db,
      items: repository,
      idGenerator,
      now: nowMs,
      scheduleSync,
    });
    readingDaysSyncEngine = readingDays.readingDaysEngine;
    // 026: one small read, and once per device the statuses as they are before any write.
    // Awaited below, so nothing can change a book before.
    const readingHistoryReady = readingDays.prepareHistory();

    const cookbookSync = wireClientCookbookSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
    });
    cookbookSyncEngine = cookbookSync.cookbookEngine;

    const itemUseCasesWithCookbooks = createItemUseCases({
      repository,
      idGenerator,
      now: nowMs,
      cookbooks: cookbookSync.cookbookUseCases,
      recordsReadingDays: true,
    });

    syncEngine = createSyncEngine({
      repository,
      remote,
      items: itemUseCasesWithCookbooks,
      pullLimit: SYNC_PULL_LIMIT,
      now: nowMs,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });

    const quoteSync = wireClientQuoteSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
    });
    bookQuotesSyncEngine = quoteSync.bookQuotesEngine;
    movieQuotesSyncEngine = quoteSync.movieQuotesEngine;

    const fitnessSync = wireClientFitnessSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
    });
    fitnessSyncEngine = fitnessSync.fitnessEngine;

    const musicPracticeSync = wireClientMusicPracticeSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
    });
    musicPracticeSyncEngine = musicPracticeSync.musicPracticeEngine;

    const plantsGardenSync = wireClientPlantsGardenSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
    });
    plantsGardenSyncEngine = plantsGardenSync.plantsGardenEngine;

    const memoriesGrowthSync = wireClientMemoriesGrowthSync({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
      idGenerator,
      now: nowMs,
      linkTargets: {
        getItem: (id) => repository.get(id),
        getWorkout: (id) => fitnessSync.workoutUseCases.getWorkout(id),
        getPlant: (id) => plantsGardenSync.plantUseCases.getPlant(id),
        // 020: called after the code projects are wired below.
        getCodeProject: (id) => codeProjects.codeProjectUseCases.getProject(id),
        // 017: people and places (wired below), merges followed, tombstones named.
        getPerson: (id) => peoplePlaces.peoplePlacesUseCases.people.resolve(id),
        getPlace: (id) => peoplePlaces.peoplePlacesUseCases.places.resolve(id),
      },
    });
    memoriesGrowthSyncEngine = memoriesGrowthSync.memoriesGrowthEngine;

    const codeProjects = wireClientCodeProjects({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
      idGenerator,
      now: nowMs,
    });
    codeProjectsSyncEngine = codeProjects.codeProjectsEngine;

    const peoplePlaces = wireClientPeoplePlaces({
      db,
      items: repository,
      pullLimit: SYNC_PULL_LIMIT,
      onLocalWrite: notifyLocalWrite,
      idGenerator,
      now: nowMs,
      // The reconcile's own writes: raw, so they never celebrate (FR-018).
      reconcileItems: () => ({
        list: () => repository.query(),
        update: (id, patch) => itemUseCasesWithCookbooks.updateItem(id, patch),
      }),
      souvenirs: memoriesGrowthSync.memoriesGrowthStores.souvenirs,
      achievements: memoriesGrowthSync.memoriesGrowthStores.achievements,
      scheduleSync,
    });
    peoplePlacesSyncEngine = peoplePlaces.peoplePlacesEngine;

    const goals = wireClientGoals({
      db,
      items: repository,
      stores: memoriesGrowthSync.memoriesGrowthStores,
      idGenerator,
      now: nowMs,
      onLocalWrite: notifyLocalWrite,
      subscriptions: [(listener) => plantsGardenSync.plantUseCases.subscribe(listener)],
    });
    sessionGoalEvents = goals.goalReachedEvents;
    goalsLocalWrite = () => goals.goalReachedEvents.localWriteHappened();

    const missedRowsRepair = createMissedRowsRepair(createIndexedDbPullCursorReset(db));

    async function runSync(): Promise<void> {
      const cookbookEngine = cookbookSyncEngine;
      const engine = syncEngine;
      const quoteEngine = bookQuotesSyncEngine;
      const movieQuoteEngine = movieQuotesSyncEngine;
      const fitnessEngine = fitnessSyncEngine;
      const musicPracticeEngine = musicPracticeSyncEngine;
      const plantsEngine = plantsGardenSyncEngine;
      const memoriesEngine = memoriesGrowthSyncEngine;
      if (
        cookbookEngine === undefined ||
        engine === undefined ||
        quoteEngine === undefined ||
        movieQuoteEngine === undefined ||
        fitnessEngine === undefined ||
        musicPracticeEngine === undefined ||
        plantsEngine === undefined ||
        memoriesEngine === undefined
      ) {
        return;
      }
      // 017: the start pass's rewritten items and souvenirs leave with this push.
      await peoplePlaces.idle();
      // 026: a pull may replace a page stamp that no reading day holds yet.
      await readingDays.keepHistory();
      // Once per device, before any group reads its cursor: rows an old pull skipped come back.
      await missedRowsRepair.beforeSync();
      // 023: every group at once; a recipe and a quote still leave after the row they point at.
      await runSyncEngines({
        dependencies: crossGroupReferences(
          {
            cookbooks: cookbookEngine,
            items: engine,
            bookQuotes: quoteEngine,
            movieQuotes: movieQuoteEngine,
          },
          outboxHasWrites(db),
        ),
        engines: [
          cookbookEngine,
          engine,
          quoteEngine,
          movieQuoteEngine,
          fitnessEngine,
          musicPracticeEngine,
          plantsEngine,
          memoriesEngine,
          ...(codeProjectsSyncEngine ? [codeProjectsSyncEngine] : []),
          ...(peoplePlacesSyncEngine ? [peoplePlacesSyncEngine] : []),
          ...(readingDaysSyncEngine ? [readingDaysSyncEngine] : []),
        ],
        connectivity,
        onStatus: publishSyncStatus,
        onPauseScheduler: () => syncScheduler?.pause(),
      });
      // Pulled rows may cross thresholds: evaluate silently (received ones never celebrate).
      if (connectivity.isOnline()) void achievementTriggers?.syncPulled();
      // 017: legacy text pulled from older app versions becomes people and places.
      void peoplePlaces.maintain();
      // 026: page changes pulled from older app versions, and the past once its date is known.
      void readingDays.keepAfterSync();
    }

    // Scheduler triggers join a run in progress; sign-out flushes through the same runs.
    const syncRunner = createSyncRunner(runSync);
    syncScheduler = createSyncScheduler({ connectivity, runSync: syncRunner.run });

    connectivity.onChange((online) => {
      if (!syncStarted) return;
      if (!online) {
        publishSyncStatus(syncStatus === "paused" ? "paused" : "offline");
        return;
      }
      if (syncStatus === "offline") {
        publishSyncStatus(syncEngine?.paused ? "paused" : "idle");
      }
    });

    // 016 US8: local single-item status writes celebrate; sync keeps the unwrapped use cases.
    const itemUseCases = wireClientCelebrations({
      db,
      items: wrapLocalWrites(itemUseCasesWithCookbooks, notifyLocalWrite),
      repository,
      now: nowMs,
      goalEvents: goals.goalReachedEvents,
    });
    const { bookQuoteUseCases, movieQuoteUseCases } = quoteSync;
    const {
      sessionTemplateUseCases: fitnessSessionTemplateUseCases,
      scheduleUseCases: fitnessScheduleUseCases,
      workoutUseCases: fitnessWorkoutUseCases,
    } = fitnessSync;
    const {
      compositionUseCases: musicCompositionUseCases,
      compositionSessionUseCases,
      djSetUseCases,
      instrumentUseCases: practiceInstrumentUseCases,
      exerciseUseCases: practiceExerciseUseCases,
      planUseCases: practicePlanUseCases,
      logUseCases: practiceLogUseCases,
      learningPieceUseCases,
    } = musicPracticeSync;
    const {
      plantUseCases,
      recordCareEvent: recordCareEventUseCases,
      cultureUseCases,
      careProfileUseCases,
    } = plantsGardenSync;

    const searchUseCase = createSearchUseCase({
      repository,
      cookbooks: cookbookSync.cookbookUseCases,
    });

    const readingSettingsUseCases = createReadingSettings({
      repository: createIndexedDbReadingGoalRepository(db),
      now: () => Date.now(),
    });

    const sessionUseCases = createSessionUseCases({
      gateway: authGateway,
      meta: repository.meta,
      connectivity,
      localData: createLocalDataWiper(db),
      // Sign-out pushes these first and asks before wiping any that could not be sent.
      pendingWrites: createIndexedDbPendingWriteCounter(db),
      sync: { flushPendingWrites: () => syncRunner.flush() },
    });

    const links = wireClientLinks({
      souvenirs: memoriesGrowthSync.memoriesGrowthStores.souvenirs,
      items: repository,
      plants: plantUseCases,
      workouts: fitnessWorkoutUseCases,
      souvenirLinkActions: souvenirLinkActionsFrom(memoriesGrowthSync.souvenirUseCases),
      codeProjects: {
        projects: codeProjects.codeProjectUseCases,
        progress: codeProjects.codeProgressUseCases,
      },
      peoplePlaces: {
        stores: peoplePlaces.peoplePlacesStores,
        achievements: memoriesGrowthSync.memoriesGrowthStores.achievements,
      },
    });

    const { suggestionsUseCases } = wireClientSuggestions({
      db,
      items: repository,
      readingDays: readingDays.wholeReadingDaysQuery,
      idGenerator,
      now: nowMs,
    });

    const resurfacing = wireClientMemoriesResurfacing({
      db,
      items: repository,
      stores: memoriesGrowthSync.memoriesGrowthStores,
      subscriptions: [
        (listener) => plantUseCases.subscribe(listener),
        (listener) => memoriesGrowthSync.memoriesGrowthStores.goals.subscribe(listener),
        (listener) => memoriesGrowthSync.memoriesGrowthStores.goalCheckins.subscribe(listener),
        (listener) => codeProjects.codeProjectUseCases.subscribe(listener),
        (listener) => codeProjects.codeProgressUseCases.subscribe(listener),
      ],
      ledgerSubscriptions: [
        (listener) => musicCompositionUseCases.subscribe(listener),
        (listener) => compositionSessionUseCases.subscribe(listener),
      ],
      // Goals whose target was reached appear in Fil de vie (015 US3).
      completedGoals: (range, sources) => goals.goalUseCases.listCompleted(range, sources),
      // 026: it subscribes to the items and the days by itself.
      readingDays: readingDays.readingDaysQuery,
      now: nowMs,
    });

    const achievements = wireClientAchievements({
      stores: memoriesGrowthSync.memoriesGrowthStores,
      domainEvents: resurfacing.domainEvents,
      items: repository,
      idGenerator,
      now: nowMs,
      linkTargets: { getItem: (id) => repository.get(id) },
      scheduleSync,
      // 015 US3: reached goals earn the `goals_completed` réalisations.
      completedGoals: (range) => goals.goalUseCases.listCompleted(range),
      // 020: « Premier projet de code noté ».
      codeProjects: { listProjects: () => codeProjects.codeProjectUseCases.listProjects() },
      // 022: « Premier morceau sorti ».
      compositions: { listCompositions: () => musicCompositionUseCases.listAllCompositions() },
    });
    achievementTriggers = achievements.triggers;
    sessionAchievements = achievementTriggers;
    void achievementTriggers.appStarted({ undoOffered: getUndoHandoff().waiting() });
    // 017: convert legacy text already on this device, offline included (FR-018).
    void peoplePlaces.maintain();

    const freeIdeaUseCases = createIdeaUseCases({ items: itemUseCases });
    // 024: project ideas, on the same item and project writes (each schedules a sync).
    const projectIdeaUseCases = createProjectIdeaUseCases({
      items: itemUseCases,
      ideas: freeIdeaUseCases,
      projects: codeProjects.codeProjectUseCases,
      today: () => codeProjects.codeProgressUseCases.today(),
      deletedIdeas: async () =>
        (await repository.query({ type: "idea", includeDeleted: true })).filter(
          (idea) => idea.deletedAt !== null,
        ),
    });
    // 021's status actions (read view, resurfacing) on a project idea write its day and its rank
    // through the 024 use cases; a free idea keeps 021's plain status write.
    const ideaUseCases: IdeaUseCases = {
      ...freeIdeaUseCases,
      setIdeaStatus: projectIdeaUseCases.setIdeaStatus,
    };

    // 025: the shopping add path reads every shopping item, deleted ones too (remembered units).
    const shoppingAdd = createShoppingAdd({
      items: itemUseCases,
      listShopping: () => repository.query({ type: "shopping", includeDeleted: true }),
      subscribe: (listener) => itemUseCases.subscribe(listener),
    });
    // 025 US4: the fiche's unit memory reads deleted shopping items too, as quick add's does.
    const shoppingUnitChoices = createShoppingUnitChoices({
      listShopping: () => repository.query({ type: "shopping", includeDeleted: true }),
    });

    const quickAddUseCases = createQuickAdd({
      items: { ...itemUseCases, listItems: () => repository.query() },
      catalog: createHttpQuickAddCatalog({ fetch: globalThis.fetch.bind(globalThis) }),
      shopping: shoppingAdd,
      // Souvenir chip, title-only row and local matches (015 US1); writes sync in the background.
      souvenirs: memoriesGrowthSync.souvenirUseCases,
      // Idée chip and row (021 US1).
      ideas: ideaUseCases,
      // 024: the « Idée » chip's « Projet ».
      projectIdeas: projectIdeaUseCases,
      // « Avec qui ? » under a souvenir just added (017 T1748).
      people: peoplePlaces.peoplePlacesUseCases.people,
      now: nowMs,
    });

    await readingHistoryReady;
    void readingDays.keepHistory();

    // 022 FR-081: the screens' composition writes celebrate; sync keeps the raw use cases.
    const screenCompositions = wireCompositionCelebrations({
      compositions: musicCompositionUseCases,
      repository,
      now: nowMs,
    });

    return {
      itemUseCases,
      bookQuoteUseCases,
      movieQuoteUseCases,
      readingSettingsUseCases,
      fitnessSessionTemplateUseCases,
      fitnessScheduleUseCases,
      fitnessWorkoutUseCases,
      cookbookUseCases: cookbookSync.cookbookUseCases,
      getFitnessUserSettings: () => fitnessSync.getUserSettings(),
      upsertFitnessUserSettings: (settings) => fitnessSync.upsertUserSettings(settings),
      updateFitnessUserSettings: (patch) => fitnessSync.updateUserSettings(patch),
      musicCompositionUseCases: screenCompositions,
      compositionSessionUseCases,
      djSetUseCases,
      practiceInstrumentUseCases,
      practiceExerciseUseCases,
      practicePlanUseCases,
      practiceLogUseCases,
      learningPieceUseCases,
      plantUseCases,
      recordCareEventUseCases,
      cultureUseCases,
      careProfileUseCases,
      ensureFitnessCatalogSeeded: () => fitnessSync.ensureCatalogSeeded(),
      fitnessExerciseCatalogUseCases: fitnessSync.exerciseCatalogUseCases,
      fitnessProgressionUseCases: fitnessSync.progressionUseCases,
      searchUseCase,
      // Sign-out wipes the database, caches (covers included, 016 FR-039) and restarts at /sign-in.
      sessionUseCases,
      suggestionsUseCases,
      souvenirUseCases: memoriesGrowthSync.souvenirUseCases,
      resolveSouvenirLinks: (links) => memoriesGrowthSync.resolveSouvenirLinks(links),
      timelineUseCases: resurfacing.timelineUseCases,
      lifeLedger: resurfacing.lifeLedger,
      onThisDayUseCases: resurfacing.onThisDayUseCases,
      goalUseCases: goals.goalUseCases,
      achievementUseCases: achievements.achievementUseCases,
      memoriesHighlightsQuery: createMemoriesHighlightsQuery({
        souvenirs: memoriesGrowthSync.memoriesGrowthStores.souvenirs,
        achievements: memoriesGrowthSync.memoriesGrowthStores.achievements,
        completedGoals: (range) => goals.goalUseCases.listCompleted(range),
      }),
      quickAddUseCases,
      shoppingAdd,
      shoppingUnitChoices,
      ideaUseCases,
      projectIdeaUseCases,
      authGateway,
      links,
      codeProjectUseCases: codeProjects.codeProjectUseCases,
      codeProgressUseCases: codeProjects.codeProgressUseCases,
      readingDayUseCases: readingDays.readingDayUseCases(itemUseCases),
      readingDaysQuery: readingDays.readingDaysQuery,
      readingInsightDays: () => readingDays.insightDays(),
      peoplePlacesUseCases: peoplePlaces.peoplePlacesUseCases,
      peopleMergeActions: peoplePlaces.peopleMergeActions,
      directEdits: wireClientDirectEdits({
        db,
        repository,
        items: itemUseCases,
        ideas: ideaUseCases,
        souvenirs: memoriesGrowthSync.souvenirUseCases,
        achievements: achievements.achievementUseCases,
        projects: {
          ...codeProjects.codeProjectUseCases,
          deleteProject: (id) => projectIdeaUseCases.deleteProjectWithIdeas(id),
          restoreProject: (id) => projectIdeaUseCases.restoreDeletedProject(id),
        },
        projectDays: codeProjects.codeProgressUseCases,
        compositions: screenCompositions,
        sessions: compositionSessionUseCases,
        bookQuotes: bookQuoteUseCases,
        movieQuotes: movieQuoteUseCases,
        cookbooks: cookbookSync.cookbookUseCases,
        goals: goals.goalUseCases,
        djSets: djSetUseCases,
        learningPieces: learningPieceUseCases,
        practiceExercises: practiceExerciseUseCases,
        plants: plantUseCases,
        cultures: cultureUseCases,
        readingGoals: readingSettingsUseCases,
        sessionTemplates: fitnessSessionTemplateUseCases,
        workouts: fitnessWorkoutUseCases,
        peoplePlaces: peoplePlaces.peoplePlacesUseCases,
        stores: memoriesGrowthSync.memoriesGrowthStores,
        withoutCelebrations: runAsUndo,
        onApplied: () => getEditHint().end(),
      }),
      wishlistShareClient: createWishlistShareClient({
        gateway: createHttpWishlistShareGateway({
          fetch: globalThis.fetch.bind(globalThis),
          baseUrl: "",
        }),
        sharer: createBrowserLinkSharer(),
        connectivity,
        items: repository,
      }),
      subscribeSyncStatus(listener) {
        syncStatusListeners.add(listener);
        listener(syncStatus);
        return () => syncStatusListeners.delete(listener);
      },
    };
  });
}

/**
 * Lazily builds the client composition root. IndexedDB and auth wiring run on
 * the first call (never at import time), so this module is safe to import
 * during server rendering as long as getters are called from the browser.
 */
export function getClientContext(): Promise<ClientContext> {
  clientContext ??= buildClientContext();
  return clientContext;
}

export function getItemUseCases(): Promise<ItemUseCases> {
  return getClientContext().then((ctx) => ctx.itemUseCases);
}

export function getBookQuoteUseCases(): Promise<BookQuoteUseCases> {
  return getClientContext().then((ctx) => ctx.bookQuoteUseCases);
}

export function getMovieQuoteUseCases(): Promise<MovieQuoteUseCases> {
  return getClientContext().then((ctx) => ctx.movieQuoteUseCases);
}

export function getReadingSettingsUseCases(): Promise<ReadingSettingsUseCases> {
  return getClientContext().then((ctx) => ctx.readingSettingsUseCases);
}

export function getFitnessSessionTemplateUseCases(): Promise<FitnessSessionTemplateUseCases> {
  return getClientContext().then((ctx) => ctx.fitnessSessionTemplateUseCases);
}

export function getFitnessScheduleUseCases(): Promise<FitnessScheduleUseCases> {
  return getClientContext().then((ctx) => ctx.fitnessScheduleUseCases);
}

export function getFitnessWorkoutUseCases(): Promise<FitnessWorkoutUseCases> {
  return getClientContext().then((ctx) => ctx.fitnessWorkoutUseCases);
}

export function getCookbookUseCases(): Promise<CookbookUseCases> {
  return getClientContext().then((ctx) => ctx.cookbookUseCases);
}

export function getFitnessUserSettings(): Promise<FitnessUserSettings | undefined> {
  return getClientContext().then((ctx) => ctx.getFitnessUserSettings());
}

export function upsertFitnessUserSettings(
  settings: FitnessUserSettings,
): Promise<FitnessUserSettings> {
  return getClientContext().then((ctx) => ctx.upsertFitnessUserSettings(settings));
}

/** Changes only the given fitness settings, each stamped so it syncs on its own. */
export function updateFitnessUserSettings(
  patch: FitnessSettingsPatch,
): Promise<FitnessUserSettings> {
  return getClientContext().then((ctx) => ctx.updateFitnessUserSettings(patch));
}

export function getMusicCompositionUseCases(): Promise<MusicCompositionUseCases> {
  return getClientContext().then((ctx) => ctx.musicCompositionUseCases);
}

/** 022: composition sessions (timer, history, old notes). */
export function getCompositionSessionUseCases(): Promise<CompositionSessionUseCases> {
  return getClientContext().then((ctx) => ctx.compositionSessionUseCases);
}

export function getDjSetUseCases(): Promise<DjSetUseCases> {
  return getClientContext().then((ctx) => ctx.djSetUseCases);
}

export function getPracticeInstrumentUseCases(): Promise<PracticeInstrumentUseCases> {
  return getClientContext().then((ctx) => ctx.practiceInstrumentUseCases);
}

export function getPracticeExerciseUseCases(): Promise<PracticeExerciseUseCases> {
  return getClientContext().then((ctx) => ctx.practiceExerciseUseCases);
}

export function getPracticePlanUseCases(): Promise<PracticePlanUseCases> {
  return getClientContext().then((ctx) => ctx.practicePlanUseCases);
}

export function getPracticeLogUseCases(): Promise<PracticeLogUseCases> {
  return getClientContext().then((ctx) => ctx.practiceLogUseCases);
}

export function getLearningPieceUseCases(): Promise<LearningPieceUseCases> {
  return getClientContext().then((ctx) => ctx.learningPieceUseCases);
}

export function getPlantUseCases(): Promise<PlantUseCases> {
  return getClientContext().then((ctx) => ctx.plantUseCases);
}

export function getRecordCareEventUseCases(): Promise<RecordCareEventUseCases> {
  return getClientContext().then((ctx) => ctx.recordCareEventUseCases);
}

export function getCultureUseCases(): Promise<CultureUseCases> {
  return getClientContext().then((ctx) => ctx.cultureUseCases);
}

export function getCareProfileUseCases(): Promise<CareProfileUseCases> {
  return getClientContext().then((ctx) => ctx.careProfileUseCases);
}

export function ensureFitnessCatalogSeeded(): Promise<void> {
  return getClientContext().then((ctx) => ctx.ensureFitnessCatalogSeeded());
}

/** The exercise catalog read from the device, never the network (019 A15). */
export function getFitnessExerciseCatalogUseCases(): Promise<ExerciseCatalogUseCases> {
  return getClientContext().then((ctx) => ctx.fitnessExerciseCatalogUseCases);
}

export function getFitnessProgressionUseCases(): Promise<FitnessProgressionUseCases> {
  return getClientContext().then((ctx) => ctx.fitnessProgressionUseCases);
}

export function getSearchUseCase(): Promise<SearchUseCase> {
  return getClientContext().then((ctx) => ctx.searchUseCase);
}

export function getSessionUseCases(): Promise<SessionUseCases> {
  return getClientContext().then((ctx) => ctx.sessionUseCases);
}

export function getSuggestionsUseCases(): Promise<SuggestionsUseCases> {
  return getClientContext().then((ctx) => ctx.suggestionsUseCases);
}

/** Souvenir use cases (015 US1): create, edit, delete/restore, list, links. Writes sync in the background. */
export function getSouvenirUseCases(): Promise<SouvenirUseCases> {
  return getClientContext().then((ctx) => ctx.souvenirUseCases);
}

/** Titles and domains of a souvenir's link targets, « missing » when the target is gone. */
export function resolveSouvenirLinks(
  links: readonly SouvenirLink[],
): Promise<ResolvedSouvenirLink[]> {
  return getClientContext().then((ctx) => ctx.resolveSouvenirLinks(links));
}

/** Fil de vie (015 US2): one month at a time, refreshed on local writes and sync pulls. */
export function getTimelineUseCases(): Promise<TimelineUseCases> {
  return getClientContext().then((ctx) => ctx.timelineUseCases);
}

/** The whole life in one read (027): the squares, the summary and the thread derive from it. */
export function getLifeLedger(): Promise<LifeLedgerUseCases> {
  return getClientContext().then((ctx) => ctx.lifeLedger);
}

/** Ce jour-là (015 US4): today's card, its per-day dismissal and the Réglages switch. */
export function getOnThisDayUseCases(): Promise<OnThisDayUseCases> {
  return getClientContext().then((ctx) => ctx.onThisDayUseCases);
}

/** Objectifs (015 US3): goals with derived progress, check-ins, `listCompleted` for Fil de vie. */
export function getGoalUseCases(): Promise<GoalUseCases> {
  return getClientContext().then((ctx) => ctx.goalUseCases);
}

/** Récap « Moments forts » (015 US6): souvenirs, réalisations and goals of a month or a year. */
export function getMemoriesHighlightsQuery(): Promise<MemoriesHighlightsQuery> {
  return getClientContext().then((ctx) => ctx.memoriesHighlightsQuery);
}

/** Réalisations (015 US5): newest first, detail, manual add/edit, delete with undo. */
export function getCodeProjectUseCases(): Promise<CodeProjectUseCases> {
  return getClientContext().then((ctx) => ctx.codeProjectUseCases);
}

export function getCodeProgressUseCases(): Promise<CodeProgressUseCases> {
  return getClientContext().then((ctx) => ctx.codeProgressUseCases);
}

/** 026: « J'ai lu aujourd'hui », past days, « Où en es-tu ? », and a book's days. */
export function getReadingDayUseCases(): Promise<ReadingDayUseCases> {
  return getClientContext().then((ctx) => ctx.readingDayUseCases);
}

/** 026: which book was read on which day, live books only (Fil de vie, « Ta semaine », 027). */
export function getReadingDaysQuery(): Promise<ReadingDaysQuery> {
  return getClientContext().then((ctx) => ctx.readingDaysQuery);
}

/** 026: the days `/books/insights` shows, right from the first opening, offline included. */
export function getReadingInsightDays(): Promise<Set<string>> {
  return getClientContext().then((ctx) => ctx.readingInsightDays());
}

/** Personnes & lieux (017): create, find by name, rename, note, delete with undo. */
export function getPeoplePlacesUseCases(): Promise<PeoplePlacesUseCases> {
  return getClientContext().then((ctx) => ctx.peoplePlacesUseCases);
}

export function getPeopleMergeActions(): Promise<ClientContext["peopleMergeActions"]> {
  return getClientContext().then((ctx) => ctx.peopleMergeActions);
}

/** 028: saves a change made in a page, and undoes it. */
export function getDirectEdits(): Promise<DirectEdits> {
  return getClientContext().then((ctx) => ctx.directEdits);
}

export function getWishlistShareClient(): Promise<WishlistShareClient> {
  return getClientContext().then((ctx) => ctx.wishlistShareClient);
}

export function getAchievementUseCases(): Promise<AchievementUseCases> {
  return getClientContext().then((ctx) => ctx.achievementUseCases);
}

export function getQuickAddUseCases(): Promise<QuickAddUseCases> {
  return getClientContext().then((ctx) => ctx.quickAddUseCases);
}

/** 025: quick add's « Ajouter aux courses » (reading, merge, revive, undo). */
export function getShoppingAdd(): Promise<ShoppingAddUseCases> {
  return getClientContext().then((ctx) => ctx.shoppingAdd);
}

export function getIdeaUseCases(): Promise<IdeaUseCases> {
  return getClientContext().then((ctx) => ctx.ideaUseCases);
}

export function getProjectIdeaUseCases(): Promise<ProjectIdeaUseCases> {
  return getClientContext().then((ctx) => ctx.projectIdeaUseCases);
}

/** 025 US4: the unit chips of a line's page. */
export function getShoppingUnitChoices(): Promise<ShoppingUnitChoices> {
  return getClientContext().then((ctx) => ctx.shoppingUnitChoices);
}

export { getCelebrationQueue } from "./client-celebrations";

/** Runs a bulk action (007): none of its writes celebrates (016 FR-045). */
export function withoutCelebrations<T>(task: () => Promise<T>): Promise<T> {
  return getClientContext().then(() => runWithoutCelebrations(task));
}

/**
 * 028 FR-018: no réalisation is created while « Annuler » is offered. Returns the release; the
 * toast only shows over a page, which the client context comes before.
 */
export function holdAchievements(): () => void {
  return sessionAchievements?.hold() ?? (() => undefined);
}

/**
 * Runs « Annuler » (028 FR-018): it celebrates nothing, and takes back the goal that the undone
 * change had reached.
 */
export function runAsUndo<T>(task: () => Promise<T>): Promise<T> {
  return withoutCelebrations(() =>
    sessionGoalEvents === undefined ? task() : sessionGoalEvents.asUndo(task),
  );
}

export function getClientLinks(): Promise<ClientLinksBundle> {
  return getClientContext().then((ctx) => ctx.links);
}

export function getAuthGateway(): Promise<AuthGateway> {
  return getClientContext().then((ctx) => ctx.authGateway);
}

export function subscribeSyncStatus(
  listener: (state: SyncStatusState) => void,
): Promise<Unsubscribe> {
  return getClientContext().then((ctx) => ctx.subscribeSyncStatus(listener));
}

export function startClientSync(): Promise<void> {
  return getClientContext().then(() => {
    syncEngine?.resume();
    cookbookSyncEngine?.resume();
    bookQuotesSyncEngine?.resume();
    movieQuotesSyncEngine?.resume();
    fitnessSyncEngine?.resume();
    musicPracticeSyncEngine?.resume();
    plantsGardenSyncEngine?.resume();
    memoriesGrowthSyncEngine?.resume();
    codeProjectsSyncEngine?.resume();
    peoplePlacesSyncEngine?.resume();
    readingDaysSyncEngine?.resume();
    syncScheduler?.resume();
    if (!syncStarted) {
      syncStarted = true;
      syncScheduler?.start();
    }
    const online = typeof navigator !== "undefined" ? navigator.onLine : true;
    if (!online) publishSyncStatus("offline");
  });
}

export function createBookBarcodeScanner(
  video: HTMLVideoElement,
  options: { onCameraState?: (state: BarcodeCameraState) => void } = {},
): {
  scanner: BarcodeScanner;
  /** Zoom and torch, once the camera reports them through `onCameraState`. */
  camera: BarcodeCameraControls;
  stopTracks(): void;
} {
  const frameSource = createCameraBarcodeFrameSource({
    video,
    onCameraState: options.onCameraState,
  });
  return {
    scanner: createPlatformBrowserBarcodeScanner({ frameSource }),
    camera: {
      setZoom: (level) => frameSource.setZoom(level),
      setTorch: (on) => frameSource.setTorch(on),
    },
    stopTracks: () => frameSource.stopTracks(),
  };
}

export function stopClientSync(): void {
  if (!syncStarted) return;
  syncStarted = false;
  syncScheduler?.stop();
  const online = typeof navigator !== "undefined" ? navigator.onLine : true;
  publishSyncStatus(online ? "idle" : "offline");
}
