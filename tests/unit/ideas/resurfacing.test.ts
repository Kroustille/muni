import { describe, expect, it } from "vitest";

import {
  MIN_AGE_DAYS,
  PREFERRED_MAX_AGE_DAYS,
  REPEAT_GAP_DAYS,
  RESURFACE_EVERY_DAYS,
  SNOOZE_DAYS,
  pickResurfacedIdea,
  type ResurfaceCandidate,
  type ResurfaceDecision,
} from "@/domain/ideas/resurfacing";

import { addDays } from "./fixtures";

/** 021 T2134: the decision table of contracts/resurfacing-rule.md, D = 2026-12-10. */

const D = "2026-12-10";

type Row = {
  /** Letter used in the table; the id sorts like the letter unless `id` is given. */
  name: string;
  /** days(notedOn, D); negative = noted in the future. */
  age: number;
  status?: ResurfaceCandidate["status"];
  deleted?: boolean;
  /** Offset from D (0 = D, -3 = D − 3). */
  resurfaced?: number;
  snoozed?: number;
  id?: string;
  createdAt?: string;
};

function candidate(row: Row): ResurfaceCandidate {
  const notedOn = addDays(D, -row.age);
  return {
    id: row.id ?? `idea-${row.name.toLowerCase()}`,
    createdAt: row.createdAt ?? `${notedOn}T10:00:00.000Z`,
    notedOn,
    status: row.status === undefined ? "open" : row.status,
    deletedAt: row.deleted === true ? `${D}T08:00:00.000Z` : null,
    resurfacedOn: row.resurfaced === undefined ? null : addDays(D, row.resurfaced),
    snoozedUntil: row.snoozed === undefined ? null : addDays(D, row.snoozed),
  };
}

function decide(...rows: Row[]): ResurfaceDecision {
  return pickResurfacedIdea({ today: D, ideas: rows.map(candidate) });
}

const show = (name: string, claim: boolean, ageDays: number, id = `idea-${name.toLowerCase()}`) =>
  ({ kind: "show", ideaId: id, claim, ageDays }) as const;
const none = (reason: "answered_today" | "resting" | "no_candidate") =>
  ({ kind: "none", reason }) as const;

describe("resurfacing constants (D8)", () => {
  it("are the spec defaults", () => {
    expect([
      MIN_AGE_DAYS,
      PREFERRED_MAX_AGE_DAYS,
      RESURFACE_EVERY_DAYS,
      REPEAT_GAP_DAYS,
      SNOOZE_DAYS,
    ]).toEqual([21, 90, 3, 14, 30]);
  });
});

describe("pickResurfacedIdea: decision table", () => {
  const CREATED_SAME = "2026-11-05T10:00:00.000Z";
  const cases: [number, Row[], ResurfaceDecision][] = [
    [1, [], none("no_candidate")],
    [2, [{ name: "A", age: 20 }], none("no_candidate")],
    [3, [{ name: "A", age: 21 }], show("A", true, 21)],
    [
      4,
      [
        { name: "A", age: 35 },
        { name: "B", age: 50 },
      ],
      show("B", true, 50),
    ],
    [
      5,
      [
        { name: "A", age: 35 },
        { name: "B", age: 120 },
      ],
      show("A", true, 35),
    ],
    [
      6,
      [
        { name: "A", age: 120 },
        { name: "B", age: 200 },
      ],
      show("B", true, 200),
    ],
    [
      7,
      [
        { name: "A", age: 35, status: "realized" },
        { name: "B", age: 25 },
      ],
      show("B", true, 25),
    ],
    [8, [{ name: "A", age: 35, status: "archived" }], none("no_candidate")],
    [9, [{ name: "A", age: 35, deleted: true }], none("no_candidate")],
    [10, [{ name: "A", age: 35, snoozed: 1 }], none("no_candidate")],
    [11, [{ name: "A", age: 35, snoozed: 0 }], show("A", true, 35)],
    [12, [{ name: "A", age: 35, snoozed: -5 }], show("A", true, 35)],
    [13, [{ name: "A", age: 35, resurfaced: 0 }], show("A", false, 35)],
    [
      14,
      [
        { name: "A", age: 35, status: "realized", resurfaced: 0 },
        { name: "B", age: 40 },
      ],
      none("answered_today"),
    ],
    [
      15,
      [
        { name: "A", age: 35, snoozed: 30, resurfaced: 0 },
        { name: "B", age: 40 },
      ],
      none("answered_today"),
    ],
    [
      16,
      [
        { name: "A", age: 35, deleted: true, resurfaced: 0 },
        { name: "B", age: 40 },
      ],
      none("answered_today"),
    ],
    [
      17,
      [
        { name: "A", age: 40, resurfaced: 0 },
        { name: "B", age: 35, resurfaced: 0 },
      ],
      show("A", false, 40),
    ],
    [
      18,
      [
        { name: "A", age: 40, resurfaced: 0, status: "realized" },
        { name: "B", age: 35, resurfaced: 0 },
      ],
      none("answered_today"),
    ],
    [
      19,
      [
        { name: "A", age: 35, resurfaced: -1 },
        { name: "B", age: 40 },
      ],
      none("resting"),
    ],
    [
      20,
      [
        { name: "A", age: 35, resurfaced: -2 },
        { name: "B", age: 40 },
      ],
      none("resting"),
    ],
    [
      21,
      [
        { name: "A", age: 35, resurfaced: -3 },
        { name: "B", age: 40 },
      ],
      show("B", true, 40),
    ],
    [22, [{ name: "A", age: 35, resurfaced: -3 }], none("no_candidate")],
    [23, [{ name: "A", age: 50, resurfaced: -14 }], show("A", true, 50)],
    [
      24,
      [
        { name: "A", age: 50, resurfaced: -14 },
        { name: "B", age: 60, resurfaced: -20 },
      ],
      show("B", true, 60),
    ],
    [
      25,
      [
        { name: "A", age: 50, resurfaced: -30 },
        { name: "B", age: 60, resurfaced: -20 },
      ],
      show("A", true, 50),
    ],
    [
      26,
      [
        { name: "A", age: 40 },
        { name: "B", age: 60, resurfaced: -40 },
      ],
      show("A", true, 40),
    ],
    [
      27,
      [
        { name: "A", age: 40, resurfaced: 2 },
        { name: "B", age: 50 },
      ],
      none("resting"),
    ],
    [
      28,
      [
        { name: "A", age: 70, deleted: true, resurfaced: -1 },
        { name: "B", age: 50 },
      ],
      none("resting"),
    ],
    [29, [{ name: "A", age: 35, status: null }], show("A", true, 35)],
    [
      30,
      [
        { name: "A", age: 35, id: "b-idea", createdAt: CREATED_SAME },
        { name: "B", age: 35, id: "a-idea", createdAt: CREATED_SAME },
      ],
      show("B", true, 35, "a-idea"),
    ],
    [31, [{ name: "A", age: -3 }], none("no_candidate")],
    [
      32,
      [
        { name: "A", age: 100, resurfaced: -20 },
        { name: "B", age: 30, resurfaced: -50 },
      ],
      show("B", true, 30),
    ],
    [
      33,
      [
        { name: "A", age: 30, resurfaced: -15 },
        { name: "B", age: 200 },
      ],
      show("B", true, 200),
    ],
  ];

  it.each(cases)("case %i", (_n, rows, expected) => {
    expect(decide(...rows)).toEqual(expected);
  });

  it("covers at least 33 rows", () => {
    expect(cases.length).toBeGreaterThanOrEqual(33);
  });
});

describe("pickResurfacedIdea: details", () => {
  it("ageDays counts calendar days across a daylight-saving change", () => {
    // 2026-10-25 is the autumn change in Paris: 46 calendar days to D.
    const decision = pickResurfacedIdea({
      today: D,
      ideas: [
        {
          id: "idea-a",
          createdAt: "2026-10-25T00:30:00.000Z",
          notedOn: "2026-10-25",
          status: "open",
          deletedAt: null,
          resurfacedOn: null,
          snoozedUntil: null,
        },
      ],
    });
    expect(decision).toEqual(show("A", true, 46));
  });

  it("claims only a new pick, never today's idea", () => {
    const fresh = decide({ name: "A", age: 30 });
    const again = decide({ name: "A", age: 30, resurfaced: 0 });
    expect(fresh.kind === "show" && fresh.claim).toBe(true);
    expect(again.kind === "show" && again.claim).toBe(false);
  });

  it("today's idea wins over the rest rule and the age rule", () => {
    // Shown today although younger than 21 days (another device's older rule, or a clock skew).
    expect(decide({ name: "A", age: 3, resurfaced: 0 })).toEqual(show("A", false, 3));
  });

  it("does not depend on the order of the input", () => {
    const rows: Row[] = [
      { name: "A", age: 35 },
      { name: "B", age: 50 },
      { name: "C", age: 120, resurfaced: -30 },
      { name: "D", age: 60, resurfaced: -20 },
    ];
    const forward = decide(...rows);
    const backward = decide(...[...rows].reverse());
    expect(backward).toEqual(forward);
  });

  it("the snooze ends on its day, not the day after", () => {
    expect(decide({ name: "A", age: 40, snoozed: 0 }).kind).toBe("show");
    expect(decide({ name: "A", age: 40, snoozed: 1 }).kind).toBe("none");
  });

  it("the repeat gap is exactly 14 days", () => {
    expect(decide({ name: "A", age: 60, resurfaced: -13 })).toEqual(none("no_candidate"));
    expect(decide({ name: "A", age: 60, resurfaced: -14 })).toEqual(show("A", true, 60));
  });
});
