import { createGoogleOAuthProvider } from "@/adapters/google/oauth-provider";
import { createSmtpMailer } from "@/adapters/mail/smtp-mailer";
import { signInEmailCopy } from "@/composition/sign-in-email-copy";
import { createTokenGenerator } from "@/adapters/node/token-generator";
import { createSignInCodeGenerator } from "@/adapters/node/sign-in-code-generator";
import { createPostgresDatabase, type PostgresDatabase } from "@/adapters/postgres/db";
import { createPostgresMagicLinkTokenRepository } from "@/adapters/postgres/magic-link-token-repository";
import { createPostgresSessionRepository } from "@/adapters/postgres/session-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createUuidIdGenerator } from "@/adapters/browser/id-generator";
import { createGoogleUseCases, type GoogleUseCases } from "@/application/auth/google";
import { createMagicLinkUseCases, type MagicLinkUseCases } from "@/application/auth/magic-link";
import { createSessionUseCases, type SessionUseCases } from "@/application/auth/sessions";
import { createEmailAllowlist } from "@/application/auth/email-allowlist";
import { createMagicLinkThrottle, createSignInCodeThrottle } from "@/application/auth/rate-limit";
import { createAuthPurge } from "@/application/auth/purge-expired";
import { createPostgresCatalogCacheRepository } from "@/adapters/postgres/catalog-cache-repository";
import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createOpenLibraryBookCatalogLookup } from "@/adapters/open-library/book-catalog-lookup";
import { createBnfBookCatalogLookup } from "@/adapters/bnf/book-catalog-lookup";
import { createMusicBrainzCatalogSearch } from "@/adapters/musicbrainz/music-catalog-search";
import { createWikidataMovieCatalogSearch } from "@/adapters/wikidata/movie-catalog-search";
import { createWikidataPosterFetcher } from "@/adapters/wikidata/poster-fetcher";
import { createOpenLibraryCoverFetcher } from "@/adapters/open-library/cover-fetcher";
import { createGuardedFetch } from "@/adapters/cover-http/guarded-fetch";
import { createFixtureCoverFetchers } from "@/adapters/cover-fixture/fixture-cover-fetchers";
import { createPostgresCoverStore } from "@/adapters/postgres/cover-store";
import { createSha256Hex } from "@/adapters/node/sha256";
import { createMissBudget } from "@/application/covers/miss-budget";
import { createResolveCover, type ResolveCover } from "@/application/covers/resolve-cover";
import type { CatalogCacheRepository } from "@/application/ports/catalog-cache-repository";
import { isOpenLibraryCoverHost, isWikimediaCoverHost } from "@/domain/cover-image";
import { createChainedBookCatalogLookup } from "@/application/books/chained-book-catalog-lookup";
import { createLookupBook, type LookupBook } from "@/application/books/lookup-book";
import { createSearchBooks, type SearchBooks } from "@/application/books/search-books";
import {
  createFetchMovieCatalogDetail,
  createSearchMovies,
  type FetchMovieCatalogDetail,
  type SearchMovies,
} from "@/application/movies/search-movies";
import { createNoOpStreamingAvailabilityLookup } from "@/adapters/streaming/no-op-streaming-availability-lookup";
import { lookupMovieStreaming as lookupMovieStreamingFn } from "@/application/movies/streaming-lookup";
import {
  createSearchMusicArtists,
  createSearchMusicTracks,
  type SearchMusicArtists,
  type SearchMusicTracks,
} from "@/application/music/search-music";
import { createPostgresBookQuoteRepository } from "@/adapters/postgres/book-quote-repository";
import { createPostgresMovieQuoteRepository } from "@/adapters/postgres/movie-quote-repository";
import {
  createBookQuoteSyncService,
  type BookQuoteSyncService,
} from "@/application/server/book-quote-sync-service";
import {
  createMovieQuoteSyncService,
  type MovieQuoteSyncService,
} from "@/application/server/movie-quote-sync-service";
import { createPostgresCookbookRepository } from "@/adapters/postgres/cookbook-repository";
import {
  createCookbookSyncService,
  type CookbookSyncService,
} from "@/application/server/cookbook-sync-service";
import {
  createFitnessSyncService,
  type FitnessSyncService,
} from "@/application/server/fitness-sync-service";
import {
  createMusicPracticeSyncService,
  type MusicPracticeSyncService,
} from "@/application/server/music-practice-sync-service";
import {
  createPlantsGardenSyncService,
  type PlantsGardenSyncService,
} from "@/application/server/plants-garden-sync-service";
import {
  createMemoriesGrowthSyncService,
  type MemoriesGrowthSyncService,
} from "@/application/server/memories-growth-sync-service";
import { createPostgresMemoriesGrowthRepositories } from "@/adapters/postgres/memories-growth-repositories";
import {
  createCodeProjectsSyncService,
  type CodeProjectsSyncService,
} from "@/application/server/code-projects-sync-service";
import { createPostgresCodeProjectsRepository } from "@/adapters/postgres/code-projects-repositories";
import {
  createPeoplePlacesSyncService,
  type PeoplePlacesSyncService,
} from "@/application/server/people-places-sync-service";
import { createPostgresPeoplePlacesRepository } from "@/adapters/postgres/people-places-repositories";
import {
  createReadingDaysSyncService,
  type ReadingDaysSyncService,
} from "@/application/server/reading-days-sync-service";
import { createPostgresReadingDaysRepository } from "@/adapters/postgres/reading-days-repository";
import { createPostgresFitnessSessionTemplateRepository } from "@/adapters/postgres/fitness-session-template-repository";
import { createPostgresFitnessScheduledSessionRepository } from "@/adapters/postgres/fitness-scheduled-session-repository";
import { createPostgresFitnessWorkoutRepository } from "@/adapters/postgres/fitness-workout-repository";
import { createPostgresFitnessSkipRepository } from "@/adapters/postgres/fitness-skip-repository";
import { createPostgresFitnessSettingsRepository } from "@/adapters/postgres/fitness-settings-repository";
import { createPostgresMusicPracticeCompositionRepository } from "@/adapters/postgres/music-practice-composition-repository";
import { createPostgresMusicPracticeDjSetRepository } from "@/adapters/postgres/music-practice-dj-set-repository";
import { createPostgresMusicPracticeInstrumentRepository } from "@/adapters/postgres/music-practice-instrument-repository";
import { createPostgresMusicPracticeExerciseRepository } from "@/adapters/postgres/music-practice-exercise-repository";
import { createPostgresMusicPracticePlanRepository } from "@/adapters/postgres/music-practice-plan-repository";
import { createPostgresMusicPracticeLogRepository } from "@/adapters/postgres/music-practice-log-repository";
import { createPostgresMusicPracticeLearningPieceRepository } from "@/adapters/postgres/music-practice-learning-piece-repository";
import { createPostgresMusicPracticeCompositionSessionRepository } from "@/adapters/postgres/music-practice-composition-session-repository";
import { createPostgresPlantsGardenPlantRepository } from "@/adapters/postgres/plants-garden-plant-repository";
import { createPostgresPlantsGardenCareEventRepository } from "@/adapters/postgres/plants-garden-care-event-repository";
import { createPostgresPlantsGardenCareProfileRepository } from "@/adapters/postgres/plants-garden-care-profile-repository";
import { createPostgresPlantsGardenCultureRepository } from "@/adapters/postgres/plants-garden-culture-repository";
import { createPostgresPlantsGardenMilestoneRepository } from "@/adapters/postgres/plants-garden-milestone-repository";
import type { ServerItemRepository } from "@/application/ports/server-item-repository";
import { createSyncService, type SyncService } from "@/application/server/sync-service";
import { createShareTokenDeriver } from "@/adapters/node/share-token-deriver";
import { createPostgresWishlistShareRepository } from "@/adapters/postgres/wishlist-share-repository";
import { createPostgresWishlistReader } from "@/adapters/postgres/wishlist-reader";
import {
  createWishlistShareService,
  type WishlistShareService,
} from "@/application/server/wishlist-share-service";
import {
  createWishlistShareLimits,
  type WishlistShareLimits,
} from "@/application/server/wishlist-share-limits";
import type { TokenGenerator } from "@/application/ports/token-generator";
import type { IdGenerator } from "@/application/ports/id-generator";
import { loadConfig, sharingDisabledMessage, type ServerConfig } from "@/composition/config";

export interface ServerContainer {
  readonly appUrl: string;
  /** TRUST_PROXY: read the client IP from the rightmost X-Forwarded-For entry. */
  readonly trustProxy: boolean;
  readonly magicLink: MagicLinkUseCases;
  readonly sessions: SessionUseCases;
  readonly google: GoogleUseCases | null;
  readonly sync: SyncService;
  readonly bookQuoteSync: BookQuoteSyncService;
  readonly movieQuoteSync: MovieQuoteSyncService;
  readonly cookbookSync: CookbookSyncService;
  readonly fitnessSync: FitnessSyncService;
  readonly musicPracticeSync: MusicPracticeSyncService;
  readonly plantsGardenSync: PlantsGardenSyncService;
  readonly memoriesGrowthSync: MemoriesGrowthSyncService;
  readonly codeProjectsSync: CodeProjectsSyncService;
  readonly peoplePlacesSync: PeoplePlacesSyncService;
  readonly readingDaysSync: ReadingDaysSyncService;
  readonly lookupBook: LookupBook;
  readonly searchBooks: SearchBooks;
  readonly searchMovies: SearchMovies;
  readonly fetchMovieCatalogDetail: FetchMovieCatalogDetail;
  readonly searchMusicArtists: SearchMusicArtists;
  readonly searchMusicTracks: SearchMusicTracks;
  readonly lookupMovieStreaming: (
    imdbId: string,
  ) => Promise<import("@/domain/item").StreamingProvider[]>;
  readonly resolveCover: ResolveCover;
  /** 018 share link: owner operations and the public page (disabled without a valid secret). */
  readonly wishlistShare: WishlistShareService;
  readonly wishlistShareLimits: WishlistShareLimits;
  readonly destroy: () => Promise<void>;
}

export function createServerContainer(
  config: ServerConfig = loadConfig(),
  database?: PostgresDatabase,
): ServerContainer {
  const pg = database ?? createPostgresDatabase(config.databaseUrl);
  const db = pg.db;
  const tokens = createTokenGenerator();
  const ids = createUuidIdGenerator();
  const now = () => new Date();

  const users = createPostgresUserRepository(db);
  const sessionRepository = createPostgresSessionRepository(db);
  const magicLinkTokens = createPostgresMagicLinkTokenRepository(db);
  // ALLOWED_EMAILS gates both sign-up paths (magic link and Google) through one list.
  const allowlist = createEmailAllowlist(config.auth.allowedEmails);
  const sessions = createSessionUseCases({
    users,
    sessions: sessionRepository,
    tokens,
    ids,
    now,
    allowlist,
  });

  const magicLink = createMagicLinkUseCases({
    magicLinkTokens,
    allowlist,
    throttle: createMagicLinkThrottle({ now: () => now().getTime() }),
    codeThrottle: createSignInCodeThrottle({ now: () => now().getTime() }),
    purge: createAuthPurge({ magicLinkTokens, sessions: sessionRepository, now }),
    mailer: createSmtpMailer({
      host: config.smtp.host,
      port: config.smtp.port,
      from: config.smtp.from,
      user: config.smtp.user,
      password: config.smtp.password,
      requireTls: config.smtp.requireTls,
      appUrl: config.appUrl,
      copy: signInEmailCopy(),
    }),
    tokens,
    codes: createSignInCodeGenerator(),
    ids,
    now,
    appUrl: config.appUrl,
  });

  const baseUrl = config.appUrl.replace(/\/+$/, "");
  const google =
    config.google === undefined
      ? null
      : createGoogleUseCases({
          oauth: createGoogleOAuthProvider({
            clientId: config.google.clientId,
            clientSecret: config.google.clientSecret,
            redirectUri: `${baseUrl}/auth/callback`,
          }),
          signInWithIdentity: sessions.signInWithIdentity,
        });

  const items = createPostgresItemRepository(db);
  const cookbooks = createPostgresCookbookRepository(db);
  const sync = createSyncService({ repository: items, cookbooks, now });
  const { bookQuoteSync, movieQuoteSync } = wireServerQuoteSync(db, items, now);
  const cookbookSync = createCookbookSyncService({ cookbooks, now });
  const fitnessSync = createFitnessSyncService({
    templates: createPostgresFitnessSessionTemplateRepository(db),
    scheduled: createPostgresFitnessScheduledSessionRepository(db),
    workouts: createPostgresFitnessWorkoutRepository(db),
    skips: createPostgresFitnessSkipRepository(db),
    settings: createPostgresFitnessSettingsRepository(db),
    now,
  });
  const musicPracticeSync = createMusicPracticeSyncService({
    compositions: createPostgresMusicPracticeCompositionRepository(db),
    djSets: createPostgresMusicPracticeDjSetRepository(db),
    instruments: createPostgresMusicPracticeInstrumentRepository(db),
    exercises: createPostgresMusicPracticeExerciseRepository(db),
    plans: createPostgresMusicPracticePlanRepository(db),
    logs: createPostgresMusicPracticeLogRepository(db),
    learningPieces: createPostgresMusicPracticeLearningPieceRepository(db),
    compositionSessions: createPostgresMusicPracticeCompositionSessionRepository(db),
    now,
  });
  const plantsGardenSync = createPlantsGardenSyncService({
    plants: createPostgresPlantsGardenPlantRepository(db),
    careEvents: createPostgresPlantsGardenCareEventRepository(db),
    careProfiles: createPostgresPlantsGardenCareProfileRepository(db),
    cultures: createPostgresPlantsGardenCultureRepository(db),
    milestones: createPostgresPlantsGardenMilestoneRepository(db),
    now,
  });
  const memoriesGrowthSync = createMemoriesGrowthSyncService({
    ...createPostgresMemoriesGrowthRepositories(db),
    now,
  });
  const codeProjectsSync = createCodeProjectsSyncService({
    repository: createPostgresCodeProjectsRepository(db),
    now,
  });
  const peoplePlacesSync = createPeoplePlacesSyncService({
    repository: createPostgresPeoplePlacesRepository(db),
    now,
  });
  const readingDaysSync = createReadingDaysSyncService({
    repository: createPostgresReadingDaysRepository(db),
    now,
  });
  const catalogCache = createPostgresCatalogCacheRepository(db);
  // ISBN lookups fall back to the BnF catalogue for French editions Open Library lacks.
  const bookCatalog = createChainedBookCatalogLookup({
    primary: createOpenLibraryBookCatalogLookup({ cache: catalogCache }),
    fallback: createBnfBookCatalogLookup({ cache: catalogCache }),
  });
  const lookupBook = createLookupBook({ catalog: bookCatalog });
  const searchBooks = createSearchBooks({ catalog: bookCatalog });
  const movieCatalog = createWikidataMovieCatalogSearch({ cache: catalogCache });
  const searchMovies = createSearchMovies({ catalog: movieCatalog });
  const fetchMovieCatalogDetail = createFetchMovieCatalogDetail({ catalog: movieCatalog });
  const musicCatalog = createMusicBrainzCatalogSearch({ cache: catalogCache });
  const searchMusicArtists = createSearchMusicArtists({ catalog: musicCatalog });
  const searchMusicTracks = createSearchMusicTracks({ catalog: musicCatalog });
  const streamingAvailability = createNoOpStreamingAvailabilityLookup();
  const lookupMovieStreaming = (imdbId: string) =>
    lookupMovieStreamingFn(imdbId, { cache: catalogCache, lookup: streamingAvailability });
  const resolveCover = wireResolveCover(db, catalogCache, config.covers, now);

  return {
    appUrl: config.appUrl,
    trustProxy: config.auth.trustProxy,
    magicLink,
    sessions,
    google,
    sync,
    bookQuoteSync,
    movieQuoteSync,
    cookbookSync,
    fitnessSync,
    musicPracticeSync,
    plantsGardenSync,
    memoriesGrowthSync,
    codeProjectsSync,
    peoplePlacesSync,
    readingDaysSync,
    lookupBook,
    searchBooks,
    searchMovies,
    fetchMovieCatalogDetail,
    searchMusicArtists,
    searchMusicTracks,
    lookupMovieStreaming,
    resolveCover,
    wishlistShare: wireWishlistShare(db, config, { tokens, ids, now, resolveCover }),
    wishlistShareLimits: createWishlistShareLimits(() => now().getTime()),
    destroy: () => pg.destroy(),
  };
}

/**
 * 018 share link. The deriver (the only holder of the key) exists only with a valid
 * SHARE_LINK_SECRET; otherwise the service runs disabled and one line says why — never the value.
 */
function wireWishlistShare(
  db: PostgresDatabase["db"],
  config: ServerConfig,
  deps: { tokens: TokenGenerator; ids: IdGenerator; now: () => Date; resolveCover: ResolveCover },
): WishlistShareService {
  const { sharing } = config;
  if (!sharing.enabled) console.warn(sharingDisabledMessage(sharing.reason));
  return createWishlistShareService({
    shares: createPostgresWishlistShareRepository(db),
    reader: createPostgresWishlistReader(db),
    deriver: sharing.enabled ? createShareTokenDeriver(sharing.key) : undefined,
    hash: deps.tokens.hash,
    ids: deps.ids,
    now: deps.now,
    appUrl: config.appUrl,
    resolveCover: deps.resolveCover,
  });
}

/** 016 covers: Postgres cache, live (guarded) or fixture fetchers, per-user miss budget. */
function wireResolveCover(
  db: PostgresDatabase["db"],
  catalogCache: CatalogCacheRepository,
  covers: ServerConfig["covers"],
  now: () => Date,
): ResolveCover {
  const fetchers =
    covers.fetcher === "fixture"
      ? createFixtureCoverFetchers({ latencyMs: covers.fixtureLatencyMs })
      : {
          // One guarded fetch per provider: each gets its own allowlist and 4-request limit.
          books: createOpenLibraryCoverFetcher({
            fetch: createGuardedFetch({ isAllowedHost: isOpenLibraryCoverHost }),
            cache: catalogCache,
            now,
          }),
          movies: createWikidataPosterFetcher({
            fetch: createGuardedFetch({ isAllowedHost: isWikimediaCoverHost }),
            cache: catalogCache,
            now,
          }),
        };
  return createResolveCover({
    store: createPostgresCoverStore(db),
    ...fetchers,
    missBudget: createMissBudget({ now: () => now().getTime() }),
    hash: createSha256Hex(),
    now,
    maxCacheBytes: covers.cacheMaxBytes,
  });
}

function wireServerQuoteSync(
  db: PostgresDatabase["db"],
  items: ServerItemRepository,
  now: () => Date,
): { bookQuoteSync: BookQuoteSyncService; movieQuoteSync: MovieQuoteSyncService } {
  const bookQuotes = createPostgresBookQuoteRepository(db);
  const movieQuotes = createPostgresMovieQuoteRepository(db);
  return {
    bookQuoteSync: createBookQuoteSyncService({ quotes: bookQuotes, items, now }),
    movieQuoteSync: createMovieQuoteSyncService({ quotes: movieQuotes, items, now }),
  };
}
