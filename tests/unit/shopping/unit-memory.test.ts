import { describe, expect, it } from "vitest";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import { rememberedUnits, type UnitMemoryEntry } from "@/domain/shopping/unit-memory";
import type { QuantityUnit } from "@/domain/units";
import { DEVICE_A, DEVICE_B, isoAt, stampAt } from "./fixtures";

const q = (
  hundredths: number,
  unit: QuantityUnit,
  note: string | null = null,
): ShoppingQuantity => ({
  hundredths,
  unit,
  note,
});

const entry = (
  name: string,
  quantity: ShoppingQuantity,
  stamp: string | undefined,
  createdMinutesBefore = 300,
): UnitMemoryEntry => ({ name, quantity, stamp, createdAt: isoAt(createdMinutesBefore) });

describe("rememberedUnits (025 FR-010, plan D7)", () => {
  it("remembers nothing from nothing", () => {
    expect(rememberedUnits([]).size).toBe(0);
  });

  it("keys by the normalized product name", () => {
    const memory = rememberedUnits([entry("Pommes", q(200, "kg"), stampAt(30))]);
    expect([...memory]).toEqual([["pomme", "kg"]]);
    expect(memory.get("pomme")).toBe("kg");
  });

  it("keeps the unit with the latest stamp per name, whatever the order", () => {
    const entries = [
      entry("Lait", q(200, "l"), stampAt(60, DEVICE_A)),
      entry("lait", q(5_000, "cl"), stampAt(10, DEVICE_B)),
      entry("LAITS", q(50_000, "ml"), stampAt(40, DEVICE_A)),
    ];
    expect(rememberedUnits(entries).get("lait")).toBe("cl");
    expect(rememberedUnits([...entries].reverse()).get("lait")).toBe("cl");
  });

  it("orders equal wall times by counter, then device (HLC)", () => {
    const entries = [
      entry("Farine", q(50_000, "g"), stampAt(20, DEVICE_A, 1)),
      entry("farine", q(100, "kg"), stampAt(20, DEVICE_A, 0)),
    ];
    expect(rememberedUnits(entries).get("farine")).toBe("g");
    const devices = [
      entry("Riz", q(100, "kg"), stampAt(20, DEVICE_B)),
      entry("riz", q(50_000, "g"), stampAt(20, DEVICE_A)),
    ];
    expect(rememberedUnits(devices).get("riz")).toBe("kg");
    expect(rememberedUnits([...devices].reverse()).get("riz")).toBe("kg");
  });

  it("skips the default, so an add at 1 never erases the memory", () => {
    const entries = [
      entry("Pommes", q(200, "kg"), stampAt(60)),
      entry("pommes", q(100, "piece"), stampAt(5)),
      entry("pommes", q(100, "piece", "bio"), stampAt(4)),
    ];
    expect(rememberedUnits(entries).get("pomme")).toBe("kg");
    expect(rememberedUnits([entry("Kinder Bueno", q(100, "piece"), stampAt(1))]).size).toBe(0);
  });

  it("remembers a number alone above 1", () => {
    const entries = [
      entry("Bananes", q(100, "kg"), stampAt(60)),
      entry("bananes", q(600, "piece"), stampAt(5)),
    ];
    expect(rememberedUnits(entries).get("banane")).toBe("piece");
  });

  it("counts deleted items: the caller passes them like the others", () => {
    // « Lait d'avoine », deleted by « Vider le panier », still feeds the memory.
    const memory = rememberedUnits([entry("Lait d'avoine", q(100, "l"), stampAt(35))]);
    expect(memory.get("lait d'avoine")).toBe("l");
  });

  it("uses createdAt for an entry without a stamp", () => {
    const old = entry("Sucre", q(100, "kg"), undefined, 600);
    const stamped = entry("sucre", q(50_000, "g"), stampAt(300));
    const recent = entry("SUCRE", q(200, "kg"), undefined, 100);
    expect(rememberedUnits([old, stamped]).get("sucre")).toBe("g");
    expect(rememberedUnits([stamped, recent]).get("sucre")).toBe("kg");
    expect(rememberedUnits([recent, stamped]).get("sucre")).toBe("kg");
  });

  it("falls back to createdAt when a stamp is malformed", () => {
    const broken = entry("Sel", q(100, "kg"), "not-an-hlc", 10);
    const stamped = entry("sel", q(50_000, "g"), stampAt(300));
    expect(rememberedUnits([broken, stamped]).get("sel")).toBe("kg");
  });

  it("keeps several names apart and ignores an empty name", () => {
    const memory = rememberedUnits([
      entry("Lait", q(200, "l"), stampAt(30)),
      entry("Lait d'avoine", q(100, "cl"), stampAt(20)),
      entry("  ", q(200, "kg"), stampAt(10)),
    ]);
    expect(Object.fromEntries(memory)).toEqual({ lait: "l", "lait d'avoine": "cl" });
  });
});
