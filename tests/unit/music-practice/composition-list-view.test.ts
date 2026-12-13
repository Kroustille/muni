import { describe, expect, it } from "vitest";

import {
  compositionListView,
  type CompositionListRow,
} from "@/application/music-practice/composition-list-view";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import { COMPOSITION_TODAY, buildComposition, buildSession, hlcAt } from "./fixtures";

let next = 0;
const id = () => `c1000000-0000-4000-8000-${String(++next).padStart(12, "0")}`;

/** A composition last touched on `day` (its title stamp), with the given state. */
function composition(
  state: Parameters<typeof buildComposition>[0],
  overrides: Partial<MusicComposition> & { day?: string } = {},
): MusicComposition {
  const { day = "2026-12-01", ...rest } = overrides;
  const row = buildComposition(state, { id: id(), ...rest }) as MusicComposition;
  const stamp = hlcAt(`${day}T12:00:00.000Z`);
  return {
    ...row,
    lastWorkedAt: null,
    fieldsUpdatedAt: Object.fromEntries(Object.keys(row.fieldsUpdatedAt).map((k) => [k, stamp])),
    ...rest,
  };
}

function view(
  compositions: MusicComposition[],
  options: {
    tab?: Parameters<typeof compositionListView>[0]["tab"];
    query?: string;
    sessions?: CompositionSession[];
  } = {},
) {
  return compositionListView({
    compositions,
    sessions: options.sessions ?? [],
    today: COMPOSITION_TODAY,
    tab: options.tab ?? "in_progress",
    query: options.query ?? "",
  });
}

const titles = (rows: CompositionListRow[]) => rows.map((row) => row.composition.title);

describe("compositionListView (ui-routes § Compositions list)", () => {
  it("« En cours » holds in_progress and legacy idea rows, grouped by stage closest to release", () => {
    const rows = [
      composition("stage_idea", { title: "Grain de sel" }),
      composition("legacy_idea", { title: "Ancienne idée" }),
      composition("stage_mixing", { title: "Nuit claire" }),
      composition("legacy_in_progress", { title: "Vieux morceau" }),
      composition("stage_arrangement", { title: "Lumière basse" }),
      composition("legacy_paused", { title: "En pause" }),
      composition("released", { title: "Sortie", status: "in_progress", finishedAt: null }),
      composition("deleted", { title: "Supprimée" }),
    ];
    const { groups } = view(rows);
    expect(groups.map((group) => group.stage)).toEqual([
      "released",
      "mixing",
      "arrangement",
      "idea",
      null,
    ]);
    expect(titles(groups.find((group) => group.stage === "idea")!.rows).sort()).toEqual([
      "Ancienne idée",
      "Grain de sel",
    ]);
    expect(titles(groups.at(-1)!.rows)).toEqual(["Vieux morceau"]);
  });

  it("orders a group by last activity, then French title order", () => {
    const rows = [
      composition("stage_mixing", { title: "Écume", day: "2026-12-05" }),
      composition("stage_mixing", { title: "brume", day: "2026-12-05" }),
      composition("stage_mixing", { title: "Zèbre", day: "2026-12-09" }),
    ];
    expect(titles(view(rows).groups[0]!.rows)).toEqual(["Zèbre", "brume", "Écume"]);
  });

  it("other tabs are flat, by last activity; « Terminées » reads the release or the end", () => {
    const released = composition("released", { title: "Sortie", day: "2026-12-02" });
    const finished = composition("legacy_finished", { title: "Finie", day: "2026-12-06" });
    const { flat } = view([released, finished, composition("stage_mixing")], { tab: "finished" });
    expect(titles(flat)).toEqual(["Finie", "Sortie"]);
    expect(flat[0]!.meta).toEqual({ kind: "finished", date: "2026-12-05" });
    expect(flat[1]!.meta).toEqual({ kind: "released", date: "2026-12-01" });
  });

  it("row meta: last session, or added when no session; running; pinned", () => {
    const worked = composition("stage_mixing", { title: "Travaillée", lastWorkedAt: "2026-12-08" });
    const fresh = composition("stage_idea", { title: "Neuve" });
    const running = composition("stage_arrangement", { title: "En séance" });
    const pinned = composition("pinned", { title: "Épinglée" });
    const session = buildSession("running", { compositionId: running.id }) as CompositionSession;
    const { groups } = view([worked, fresh, running, pinned], { sessions: [session] });
    const rows = groups.flatMap((group) => group.rows);
    const byTitle = (title: string) => rows.find((row) => row.composition.title === title)!;
    expect(byTitle("Travaillée").meta).toEqual({ kind: "lastSession", day: "2026-12-08" });
    expect(byTitle("Neuve").meta).toEqual({ kind: "added", day: "2026-12-01" });
    expect(byTitle("En séance").running).toBe(true);
    expect(byTitle("Épinglée").pinned).toBe(true);
    expect(byTitle("Neuve").pinned).toBe(false);
  });

  it("searches titles without case or accents", () => {
    const rows = [
      composition("stage_mixing", { title: "Écume" }),
      composition("stage_mixing", { title: "Brume" }),
    ];
    expect(titles(view(rows, { query: "ecu" }).groups.flatMap((g) => g.rows))).toEqual(["Écume"]);
  });

  it("counts every tab, and says when everything is empty", () => {
    const empty = view([]);
    expect(empty.empty).toBe(true);
    const some = view([composition("legacy_paused")]);
    expect(some.empty).toBe(false);
    expect(some.groups).toEqual([]);
    expect(some.counts).toMatchObject({ in_progress: 0, paused: 1 });
  });
});
