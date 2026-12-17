import { describe, expect, it, vi } from "vitest";

import { libraryOverview } from "@/application/library/library-overview";
import { createTodayUseCases, type TodayDeps } from "@/application/today/today-use-cases";
import { emptyMusicPracticeRecapRepository } from "@/application/ports/music-practice-recap-repository";
import { emptyPlantsRecapRepository } from "@/application/ports/plants-recap-repository";
import type { Item } from "@/domain/item";

import { InMemoryBookQuoteRepository } from "../../helpers/in-memory-book-quote-repository";
import { InMemoryFitnessWorkoutRepository } from "../recap/recap-fixtures";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMovieQuoteRepository } from "../../helpers/in-memory-movie-quote-repository";
import {
  archivedOne,
  deletedOne,
  liveProject,
  otherProject,
  projectIdeasInEveryState,
} from "./fixtures";

/** 024 T2422: the Idées list's count and resurfacing see free ideas only (FR-010, FR-011). */

const LIVE_IDS = new Set([liveProject().id, otherProject().id, archivedOne().id]);

describe("the Bibliothèque count of « Idées » (FR-010)", () => {
  it("counts free ideas, orphans included, and leaves project ideas out", () => {
    const ideas = Object.values(projectIdeasInEveryState()).filter(
      (idea) => idea.deletedAt === null,
    );
    const free = ideas.filter(
      (idea) => (idea.projectId ?? null) === null || !LIVE_IDS.has(idea.projectId!),
    );
    expect(free.length).toBeGreaterThan(0);
    expect(free.length).toBeLessThan(ideas.length);
    expect(libraryOverview(ideas, { liveProjectIds: LIVE_IDS }).idea.total).toBe(free.length);
  });

  it("counts every idea when no project is known (021 as before)", () => {
    const ideas = Object.values(projectIdeasInEveryState()).filter(
      (idea) => idea.deletedAt === null,
    );
    expect(libraryOverview(ideas).idea.total).toBe(ideas.length);
  });
});

describe("resurfacing on Aujourd'hui (FR-011)", () => {
  async function rowsHandedToResurfacing(projects = [liveProject(), archivedOne(), deletedOne()]) {
    const ideas = projectIdeasInEveryState();
    const repository = new InMemoryItemRepository();
    for (const idea of Object.values(ideas)) await repository.put(idea, { enqueue: false });
    const resurface = vi.fn(async () => null);
    const deps: TodayDeps = {
      items: repository,
      recap: {
        fitnessWorkouts: new InMemoryFitnessWorkoutRepository(),
        musicPractice: emptyMusicPracticeRecapRepository,
        plants: emptyPlantsRecapRepository,
      },
      bookQuotes: new InMemoryBookQuoteRepository(),
      movieQuotes: new InMemoryMovieQuoteRepository(),
      souvenirs: { list: async () => [] },
      codeProjects: {
        listProjects: async () => projects.filter((project) => project.deletedAt === null),
        listProgress: async () => [],
      },
      resurfacing: { resurface },
      now: () => Date.parse("2026-12-17T12:00:00.000Z"),
    };
    await createTodayUseCases(deps).load();
    const [rows] = resurface.mock.calls[0] as unknown as [Item[]];
    return { ideas, rows };
  }

  it("never offers an idea of a live project, archived ones included; orphans stay free", async () => {
    const { ideas, rows } = await rowsHandedToResurfacing();
    const ids = new Set(rows.map((row) => row.id));
    expect(ids.has(ideas.freeOpen.id)).toBe(true);
    expect(ids.has(ideas.orphan.id)).toBe(true);
    expect(ids.has(ideas.openFirst.id)).toBe(false);
    expect(ids.has(ideas.realizedToday.id)).toBe(false);
    expect(ids.has(ideas.archivedProjectIdea.id)).toBe(false);
  });

  it("hands the ideas of a project that is not live here over as free ideas", async () => {
    // Only « Muni » is live on this device: the other project's idea is an orphan.
    const { ideas, rows } = await rowsHandedToResurfacing([liveProject()]);
    const ids = new Set(rows.map((row) => row.id));
    expect(ids.has(ideas.archivedProjectIdea.id)).toBe(true);
    expect(ids.has(ideas.openFirst.id)).toBe(false);
  });
});
