import { describe, expect, it } from "vitest";
import { compareHlc } from "@/domain/clock";
import { productNameKey } from "@/domain/shopping/product-name";
import { QUANTITY_MAX_HUNDREDTHS, type ShoppingQuantity } from "@/domain/shopping/quantity";
import {
  decideShoppingAdd,
  type ShoppingAddDecision,
  type ShoppingLine,
} from "@/domain/shopping/shopping-add-decision";
import { ALL_UNITS_ORDER, type QuantityUnit } from "@/domain/units";
import { DEVICE_A, DEVICE_B, fixtureId, isoAt, stampAt } from "./fixtures";
import { randomInt, randomPick, seededRandom } from "./seeded-random";

const q = (
  hundredths: number,
  unit: QuantityUnit,
  note: string | null = null,
): ShoppingQuantity => ({
  hundredths,
  unit,
  note,
});

let nextId = 100;
function line(
  name: string,
  quantity: ShoppingQuantity,
  options: {
    checked?: boolean;
    createdMinutesBefore?: number;
    checkedStamp?: string;
    id?: string;
  } = {},
): ShoppingLine {
  return {
    id: options.id ?? fixtureId(nextId++),
    name,
    checked: options.checked ?? false,
    createdAt: isoAt(options.createdMinutesBefore ?? 100),
    checkedStamp: options.checkedStamp,
    quantity,
  };
}

const add = (name: string, quantity: ShoppingQuantity) => ({ name, quantity });

describe("decideShoppingAdd: merge (FR-017)", () => {
  it("adds up into an unchecked line with the same name and unit", () => {
    const pommes = line("Pommes", q(200, "kg"));
    expect(decideShoppingAdd([pommes], add("pommes", q(100, "kg")))).toEqual({
      kind: "merge",
      line: pommes,
      next: q(300, "kg"),
    });
  });

  it("sums exactly: 0,1 kg + 0,2 kg is 0,3 kg", () => {
    const sucre = line("Sucre", q(10, "kg"));
    const decision = decideShoppingAdd([sucre], add("sucre", q(20, "kg")));
    expect(decision).toMatchObject({ kind: "merge", next: q(30, "kg") });
  });

  it("treats the default and a number alone as one unit (« Kinder Bueno » twice makes 2)", () => {
    const kinder = line("Kinder Bueno", q(100, "piece"));
    expect(decideShoppingAdd([kinder], add("kinder bueno", q(100, "piece")))).toMatchObject({
      kind: "merge",
      next: q(200, "piece"),
    });
    expect(decideShoppingAdd([kinder], add("Kinder Bueno", q(300, "piece")))).toMatchObject({
      kind: "merge",
      next: q(400, "piece"),
    });
  });

  it("matches the name by its key: case, accents and plural ignored", () => {
    const oeufs = line("Œufs", q(600, "piece"));
    expect(decideShoppingAdd([oeufs], add("OEUF", q(600, "piece")))).toMatchObject({
      kind: "merge",
      line: oeufs,
      next: q(1200, "piece"),
    });
  });

  it("merges a compatible précision: equal by key, or one side empty", () => {
    const bio = line("Pommes", q(200, "kg", "bio"));
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg")))).toMatchObject({
      kind: "merge",
      next: q(300, "kg", "bio"),
    });
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg", "Bio ")))).toMatchObject({
      kind: "merge",
      next: q(300, "kg", "bio"),
    });
    const plain = line("Pommes", q(200, "kg"));
    expect(decideShoppingAdd([plain], add("pommes", q(100, "kg", "bio")))).toMatchObject({
      kind: "merge",
      next: q(300, "kg", "bio"),
    });
    const blank = line("Pommes", q(200, "kg", ""));
    expect(decideShoppingAdd([blank], add("pommes", q(100, "kg", "bio")))).toMatchObject({
      kind: "merge",
      next: q(300, "kg", "bio"),
    });
  });

  it("takes the exact précision first, then the oldest line", () => {
    const oldPlain = line("Pommes", q(100, "kg"), { createdMinutesBefore: 300 });
    const newBio = line("Pommes", q(100, "kg", "bio"), { createdMinutesBefore: 100 });
    const lines = [newBio, oldPlain];
    expect(decideShoppingAdd(lines, add("pommes", q(50, "kg", "bio")))).toMatchObject({
      kind: "merge",
      line: newBio,
    });
    expect(decideShoppingAdd(lines, add("pommes", q(50, "kg")))).toMatchObject({
      kind: "merge",
      line: oldPlain,
    });

    const oldBio = line("Pommes", q(100, "kg", "bio"), { createdMinutesBefore: 400 });
    const newFrais = line("Pommes", q(100, "kg", "frais"), { createdMinutesBefore: 50 });
    expect(decideShoppingAdd([newFrais, oldBio], add("pommes", q(50, "kg")))).toMatchObject({
      kind: "merge",
      line: oldBio,
    });
  });

  it("breaks a createdAt tie by id (decision 31)", () => {
    const b = line("Lait", q(100, "l"), { id: fixtureId(2), createdMinutesBefore: 60 });
    const a = line("Lait", q(100, "l"), { id: fixtureId(1), createdMinutesBefore: 60 });
    expect(decideShoppingAdd([b, a], add("lait", q(100, "l")))).toMatchObject({ line: a });
  });

  it("merges into an unchecked line rather than reviving a checked one", () => {
    const checked = line("Lait", q(100, "l"), { checked: true, checkedStamp: stampAt(1) });
    const open = line("Lait", q(100, "l"));
    expect(decideShoppingAdd([checked, open], add("lait", q(50, "l")))).toMatchObject({
      kind: "merge",
      line: open,
      next: q(150, "l"),
    });
  });
});

describe("decideShoppingAdd: revive (FR-018)", () => {
  it("unchecks the line checked last, with the add's number and unit", () => {
    const older = line("Lait", q(200, "l"), { checked: true, checkedStamp: stampAt(60, DEVICE_B) });
    const latest = line("Lait", q(100, "l"), {
      checked: true,
      checkedStamp: stampAt(10, DEVICE_A),
    });
    expect(decideShoppingAdd([latest, older], add("lait", q(5_000, "cl")))).toEqual({
      kind: "revive",
      line: latest,
      next: q(5_000, "cl"),
    });
    expect(decideShoppingAdd([older, latest], add("lait", q(5_000, "cl")))).toMatchObject({
      line: latest,
    });
  });

  it("keeps the line's précision unless the add carries one", () => {
    const bio = line("Pommes", q(200, "kg", "bio"), { checked: true, checkedStamp: stampAt(5) });
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg")))).toMatchObject({
      kind: "revive",
      next: q(100, "kg", "bio"),
    });
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg", "")))).toMatchObject({
      next: q(100, "kg", "bio"),
    });
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg", "frais")))).toMatchObject({
      kind: "revive",
      next: q(100, "kg", "frais"),
    });
  });

  it("revives when the unchecked lines do not fit the add", () => {
    const openKg = line("Pommes", q(200, "kg"));
    const checked = line("Pommes", q(600, "piece"), { checked: true, checkedStamp: stampAt(5) });
    expect(decideShoppingAdd([openKg, checked], add("pommes", q(300, "piece")))).toEqual({
      kind: "revive",
      line: checked,
      next: q(300, "piece"),
    });
  });

  it("ranks a check without a stamp by its createdAt, as the memory does", () => {
    const unstamped = line("Riz", q(100, "kg"), { checked: true, createdMinutesBefore: 10 });
    const stamped = line("Riz", q(100, "kg"), {
      checked: true,
      checkedStamp: stampAt(500),
      createdMinutesBefore: 600,
    });
    expect(decideShoppingAdd([stamped, unstamped], add("riz", q(50, "kg")))).toMatchObject({
      line: unstamped,
    });
    const recentCheck = line("Riz", q(100, "kg"), {
      checked: true,
      checkedStamp: stampAt(1),
      createdMinutesBefore: 600,
    });
    expect(decideShoppingAdd([unstamped, recentCheck], add("riz", q(50, "kg")))).toMatchObject({
      line: recentCheck,
    });
    const older = line("Riz", q(100, "kg"), { checked: true, createdMinutesBefore: 50 });
    expect(decideShoppingAdd([older, unstamped], add("riz", q(50, "kg")))).toMatchObject({
      line: unstamped,
    });
  });
});

describe("decideShoppingAdd: create (FR-019)", () => {
  it("creates on an empty list or for an unknown name", () => {
    expect(decideShoppingAdd([], add("Pommes", q(200, "kg")))).toEqual({ kind: "create" });
    const lait = line("Lait", q(100, "l"));
    expect(decideShoppingAdd([lait], add("Pommes", q(200, "kg")))).toEqual({ kind: "create" });
  });

  it("creates for another unit: nothing converts", () => {
    const pommes = line("Pommes", q(200, "kg"));
    expect(decideShoppingAdd([pommes], add("pommes", q(50_000, "g")))).toEqual({ kind: "create" });
    expect(decideShoppingAdd([pommes], add("pommes", q(100, "piece")))).toEqual({ kind: "create" });
  });

  it("creates for another précision", () => {
    const bio = line("Pommes", q(200, "kg", "bio"));
    expect(decideShoppingAdd([bio], add("pommes", q(100, "kg", "frais")))).toEqual({
      kind: "create",
    });
  });

  it("creates when the sum would go above 9999", () => {
    const many = line("Clous", q(900_000, "piece"));
    expect(decideShoppingAdd([many], add("clous", q(100_000, "piece")))).toEqual({
      kind: "create",
    });
    expect(decideShoppingAdd([many], add("clous", q(99_900, "piece")))).toMatchObject({
      kind: "merge",
      next: q(QUANTITY_MAX_HUNDREDTHS, "piece"),
    });
  });

  it("keeps « lait d'avoine » apart from « lait »", () => {
    const lait = line("Lait", q(100, "l"));
    const checked = line("Lait", q(100, "l"), { checked: true, checkedStamp: stampAt(5) });
    expect(decideShoppingAdd([lait, checked], add("lait d'avoine", q(100, "l")))).toEqual({
      kind: "create",
    });
  });
});

// --------------------------------------------------------------------------------------------
// SC-005: a property test over random sequences on one device.

const NAMES = ["Pommes", "pomme", "POMMES", "Lait", "lait d'avoine", "Œufs", "oeufs", "Kinder"];
const NOTES = [null, null, null, "bio", "Bio", "frais", ""];

const hasNote = (note: string | null) => note !== null && productNameKey(note) !== "";
const compatible = (a: string | null, b: string | null) =>
  !hasNote(a) || !hasNote(b) || productNameKey(a!) === productNameKey(b!);
const fits = (a: ShoppingQuantity, b: ShoppingQuantity) =>
  a.hundredths + b.hundredths <= QUANTITY_MAX_HUNDREDTHS;

/** Unchecked lines an add of `quantity` under `name` could merge into. */
function mergeable(lines: readonly ShoppingLine[], name: string, quantity: ShoppingQuantity) {
  return lines.filter(
    (l) =>
      !l.checked &&
      productNameKey(l.name) === productNameKey(name) &&
      l.quantity.unit === quantity.unit &&
      compatible(l.quantity.note, quantity.note) &&
      fits(l.quantity, quantity),
  );
}

function randomQuantity(random: () => number): ShoppingQuantity {
  const unit = randomPick(random, ALL_UNITS_ORDER);
  const hundredths =
    random() < 0.1
      ? randomInt(random, 400_000, QUANTITY_MAX_HUNDREDTHS)
      : randomInt(random, 1, 3000);
  return q(hundredths, unit, randomPick(random, NOTES));
}

type Simulation = { lines: ShoppingLine[]; clock: number; ids: number };

function checkAdd(sim: Simulation, name: string, quantity: ShoppingQuantity): ShoppingAddDecision {
  const before = sim.lines.map((l) => ({ ...l }));
  const decision = decideShoppingAdd(before, { name, quantity });
  const candidates = mergeable(before, name, quantity);

  if (candidates.length > 0) {
    expect(decision.kind).toBe("merge");
  } else {
    expect(decision.kind).not.toBe("merge");
  }

  if (decision.kind === "merge") {
    expect(candidates.map((l) => l.id)).toContain(decision.line.id);
    const sum = decision.line.quantity.hundredths + quantity.hundredths;
    expect(decision.next.hundredths).toBe(sum);
    expect(Number.isInteger(decision.next.hundredths)).toBe(true);
    const decimal = Number(
      (decision.line.quantity.hundredths / 100 + quantity.hundredths / 100).toFixed(2),
    );
    expect(decision.next.hundredths / 100).toBe(decimal);
    expect(decision.next.unit).toBe(quantity.unit);
    expect(decision.next.note).toBe(
      hasNote(decision.line.quantity.note) ? decision.line.quantity.note : quantity.note,
    );
  } else if (decision.kind === "revive") {
    const checked = before.filter(
      (l) => l.checked && productNameKey(l.name) === productNameKey(name),
    );
    const latest = checked.reduce((best, l) =>
      compareHlc(l.checkedStamp!, best.checkedStamp!) > 0 ? l : best,
    );
    expect(decision.line.id).toBe(latest.id);
    expect(decision.next).toEqual({
      hundredths: quantity.hundredths,
      unit: quantity.unit,
      note: hasNote(quantity.note) ? quantity.note : decision.line.quantity.note,
    });
  } else {
    expect(before.some((l) => l.checked && productNameKey(l.name) === productNameKey(name))).toBe(
      false,
    );
  }
  return decision;
}

function step(sim: Simulation, random: () => number, unitEdits: boolean) {
  const roll = random();
  sim.clock += 1;
  const stamp = stampAt(10_000 - sim.clock, DEVICE_A);
  if (roll < 0.6 || sim.lines.length === 0) {
    const name = randomPick(random, NAMES);
    const quantity = randomQuantity(random);
    const decision = checkAdd(sim, name, quantity);
    if (decision.kind === "create") {
      sim.lines.push({
        id: fixtureId(++sim.ids),
        name,
        checked: false,
        createdAt: isoAt(10_000 - sim.clock),
        checkedStamp: undefined,
        quantity,
      });
    } else {
      const target = sim.lines.find((l) => l.id === decision.line.id)!;
      target.quantity = decision.next;
      target.checked = false;
    }
  } else if (roll < 0.8) {
    const target = randomPick(random, sim.lines);
    target.checked = true;
    target.checkedStamp = stamp;
  } else if (roll < 0.9 && unitEdits) {
    const target = randomPick(random, sim.lines);
    target.quantity = { ...target.quantity, unit: randomPick(random, ALL_UNITS_ORDER) };
  } else {
    const target = randomPick(random, sim.lines);
    sim.lines = sim.lines.filter((l) => l.id !== target.id);
  }
}

/** No two unchecked lines that one add could have merged. */
function expectNoMergeablePair(lines: readonly ShoppingLine[]) {
  const open = lines.filter((l) => !l.checked);
  for (const [i, a] of open.entries()) {
    for (const b of open.slice(i + 1)) {
      const mergeablePair =
        productNameKey(a.name) === productNameKey(b.name) &&
        a.quantity.unit === b.quantity.unit &&
        compatible(a.quantity.note, b.quantity.note) &&
        fits(a.quantity, b.quantity);
      expect(mergeablePair, `${a.name} / ${b.name}`).toBe(false);
    }
  }
}

describe("decideShoppingAdd: SC-005 property", () => {
  const SEQUENCES = 300;
  const STEPS = 60;
  // 3–4 s with coverage on a CI runner, 7 s on a slow one: past Vitest's default 5 s.
  const TIMEOUT_MS = 60_000;

  it(
    "never adds a second mergeable unchecked line, and every sum is exact (adds, checks, deletes)",
    () => {
      for (let seed = 1; seed <= SEQUENCES; seed++) {
        const random = seededRandom(seed);
        const sim: Simulation = { lines: [], clock: 0, ids: 1000 };
        for (let i = 0; i < STEPS; i++) {
          step(sim, random, false);
          expectNoMergeablePair(sim.lines);
        }
      }
    },
    TIMEOUT_MS,
  );

  it(
    "decides each add right after unit edits too",
    () => {
      for (let seed = 1; seed <= SEQUENCES; seed++) {
        const random = seededRandom(10_000 + seed);
        const sim: Simulation = { lines: [], clock: 0, ids: 1000 };
        for (let i = 0; i < STEPS; i++) step(sim, random, true);
      }
    },
    TIMEOUT_MS,
  );
});
