import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  QuantityControl,
  QuantityControlView,
  type QuantityControlProps,
  type QuantityControlViewProps,
} from "@/components/shopping/quantity-control";
import { quantityAnnouncementFr, shownUnits } from "@/components/shopping/quantity-control-logic";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

/** 025 FR-025, FR-026: the quantity control of quick add and the fiche. */

const NBSP = "\u00a0";

const q = (hundredths: number, unit: QuantityUnit = "piece", note: string | null = null) =>
  ({ hundredths, unit, note }) satisfies ShoppingQuantity;

const LIQUID = { putForward: ["l", "cl", "ml"], others: ["piece", "g", "kg"] } satisfies {
  putForward: QuantityUnit[];
  others: QuantityUnit[];
};
const EVERY_UNIT = { putForward: ["piece", "g", "kg", "ml", "cl", "l"], others: [] } satisfies {
  putForward: QuantityUnit[];
  others: QuantityUnit[];
};

function render(props: Partial<QuantityControlProps> = {}): Markup {
  const html = renderToStaticMarkup(
    createElement(QuantityControl, {
      value: q(200, "l"),
      units: LIQUID,
      lot: null,
      onChange: () => {},
      ...props,
    }),
  );
  return new Markup(html);
}

function view(props: Partial<QuantityControlViewProps> = {}) {
  const onChange = vi.fn<(next: ShoppingQuantity) => void>();
  const onExpand = vi.fn();
  const tree = QuantityControlView({
    value: q(200, "l"),
    units: LIQUID,
    lot: null,
    onChange,
    expanded: false,
    onExpand,
    announcement: "",
    testId: "quantity-control",
    fieldId: "field",
    ...props,
  });
  return { tree, onChange, onExpand };
}

/** The element of `tree` whose data-testid is `testId` (the view's own markup, not expanded). */
function byTestId(tree: ReactNode, testId: string): ReactElement<Record<string, unknown>> {
  const found = findElement(tree, (element) => element.props["data-testid"] === testId);
  if (!found) throw new Error(`no element with data-testid ${testId}`);
  return found;
}

function findElement(
  node: ReactNode,
  match: (element: ReactElement<Record<string, unknown>>) => boolean,
): ReactElement<Record<string, unknown>> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child as ReactNode, match);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (match(node)) return node;
  return findElement(node.props.children as ReactNode, match);
}

const call = (
  element: ReactElement<Record<string, unknown>>,
  handler: string,
  ...args: unknown[]
) => (element.props[handler] as (...a: unknown[]) => void)(...args);

describe("QuantityControl: − / +", () => {
  it("labels the steps of the current unit", () => {
    const doc = render({ value: q(200, "l") });
    expect(doc.attr("quantity-control-less", "aria-label")).toBe(`Retirer 0,5${NBSP}L`);
    expect(doc.attr("quantity-control-more", "aria-label")).toBe(`Ajouter 0,5${NBSP}L`);
    expect(doc.attr("quantity-control-less", "disabled")).toBeNull();
  });

  it("disables − where the result would be 0 or less", () => {
    expect(render({ value: q(50, "l") }).attr("quantity-control-less", "disabled")).toBe("");
    expect(render({ value: q(100) }).attr("quantity-control-less", "disabled")).toBe("");
    expect(render({ value: q(100) }).attr("quantity-control-more", "disabled")).toBeNull();
  });

  it("goes from lot to lot on a lot product, never below one lot", () => {
    const doc = render({ value: q(600), lot: 6, units: EVERY_UNIT });
    expect(doc.attr("quantity-control-less", "disabled")).toBe("");
    expect(doc.attr("quantity-control-less", "aria-label")).toBe("Retirer 6");
    expect(doc.attr("quantity-control-more", "aria-label")).toBe("Passer à 12");
  });

  it("steps through onChange, keeping the unit and the précision", () => {
    const { tree, onChange } = view({ value: q(200, "l", "bio") });
    call(byTestId(tree, "quantity-control-more"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(q(250, "l", "bio"));
    call(byTestId(tree, "quantity-control-less"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(q(150, "l", "bio"));
  });

  it("steps to the next lot", () => {
    const { tree, onChange } = view({ value: q(700), lot: 6, units: EVERY_UNIT });
    call(byTestId(tree, "quantity-control-more"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(q(1200));
    call(byTestId(tree, "quantity-control-less"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(q(600));
  });

  it("shows the value as text without the number field", () => {
    const doc = render({ value: q(250, "l") });
    expect(doc.text("quantity-control-value")).toBe(`2,5${NBSP}L`);
    expect(render({ value: q(100) }).text("quantity-control-value")).toBe("1");
    expect(doc.count("input")).toBe(0);
  });
});

describe("QuantityControl: unit chips", () => {
  it("puts the put-forward units first, the current one pressed", () => {
    const doc = render({ value: q(200, "l") });
    expect(doc.chips()).toEqual([
      ["L", "true"],
      ["cl", "false"],
      ["ml", "false"],
    ]);
    expect(doc.attr("quantity-control-units", "role")).toBe("group");
    expect(doc.attr("quantity-control-units", "aria-label")).toBe("Unité");
  });

  it("keeps the rest behind « Autre unité »", () => {
    const doc = render({ value: q(200, "l") });
    expect(doc.text("quantity-control-other")).toBe("Autre unité");
    expect(doc.attr("quantity-control-other", "aria-expanded")).toBe("false");
    expect(doc.has("quantity-control-unit-g")).toBe(false);
  });

  it("reveals the other units in place", () => {
    const { tree, onExpand } = view();
    call(byTestId(tree, "quantity-control-other"), "onClick");
    expect(onExpand).toHaveBeenCalledOnce();

    const expanded = view({ expanded: true }).tree;
    const doc = new Markup(renderToStaticMarkup(expanded as ReactElement));
    expect(doc.chips().map(([label]) => label)).toEqual(["L", "cl", "ml", "à la pièce", "g", "kg"]);
    expect(doc.has("quantity-control-other")).toBe(false);
  });

  it("always shows the current unit, even when it is not put forward", () => {
    const doc = render({ value: q(50_000, "g") });
    expect(doc.chips()).toEqual([
      ["L", "false"],
      ["cl", "false"],
      ["ml", "false"],
      ["g", "true"],
    ]);
    expect(doc.has("quantity-control-other")).toBe(true);
  });

  it("shows no « Autre unité » when every unit is out", () => {
    expect(render({ value: q(100), units: EVERY_UNIT }).has("quantity-control-other")).toBe(false);
  });

  it("changes the unit and keeps the number (nothing converts)", () => {
    const { tree, onChange } = view({ value: q(200, "l", "bio") });
    call(byTestId(tree, "quantity-control-unit-cl"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(q(200, "cl", "bio"));
    call(byTestId(tree, "quantity-control-unit-l"), "onClick");
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("labels number alone « à la pièce »", () => {
    expect(render({ value: q(300), units: EVERY_UNIT }).chips()[0]).toEqual(["à la pièce", "true"]);
  });
});

describe("QuantityControl: number field", () => {
  const field = (over: Partial<NonNullable<QuantityControlViewProps["numberField"]>> = {}) => ({
    draft: "1,5",
    onDraft: vi.fn(),
    onCommit: vi.fn(),
    ...over,
  });

  it("shows the number between − and +, labelled « Quantité »", () => {
    const doc = render({ value: q(150, "l"), numberField: { onCommit: () => {} } });
    expect(doc.attr("quantity-control-number", "value")).toBe("1,5");
    expect(doc.attr("quantity-control-number", "inputmode")).toBe("decimal");
    expect(doc.labelOf("quantity-control-number")).toBe("Quantité");
    expect(doc.has("quantity-control-value")).toBe(false);
    expect(
      doc.order(["quantity-control-less", "quantity-control-number", "quantity-control-more"]),
    ).toBe(true);
  });

  it("writes the number without grouping", () => {
    const doc = render({ value: q(150_000, "g"), numberField: { onCommit: () => {} } });
    expect(doc.attr("quantity-control-number", "value")).toBe("1500");
  });

  it("commits the typed text on blur and on Return only", () => {
    const numberField = field();
    const input = byTestId(view({ numberField }).tree, "quantity-control-number");
    call(input, "onChange", { target: { value: "3" } });
    expect(numberField.onDraft).toHaveBeenCalledWith("3");
    call(input, "onBlur");
    expect(numberField.onCommit).toHaveBeenLastCalledWith("1,5");
    const preventDefault = vi.fn();
    call(input, "onKeyDown", { key: "a", preventDefault });
    expect(numberField.onCommit).toHaveBeenCalledOnce();
    call(input, "onKeyDown", { key: "Enter", preventDefault });
    expect(numberField.onCommit).toHaveBeenCalledTimes(2);
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("shows a calm message, tied to the field", () => {
    const message = "Écris un nombre entre 0,01 et 9 999, avec deux décimales au plus.";
    const doc = render({ value: q(150, "l"), numberField: { onCommit: () => {}, error: message } });
    expect(doc.attr("quantity-control-number", "aria-invalid")).toBe("true");
    const describedBy = doc.attr("quantity-control-number", "aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(doc.textById(describedBy!)).toBe(message);
    expect(doc.html).toContain('role="alert"');
    expect(doc.html).not.toMatch(/erreur\s*:/iu);
  });

  it("has no message when the number is fine", () => {
    const doc = render({ value: q(150, "l"), numberField: { onCommit: () => {} } });
    expect(doc.attr("quantity-control-number", "aria-invalid")).toBeNull();
    expect(doc.html).not.toContain('role="alert"');
  });
});

describe("QuantityControl: announcements and targets", () => {
  it("has a status line for the new value", () => {
    const doc = render();
    expect(doc.attr("quantity-control-status", "role")).toBe("status");
    const { tree } = view({ announcement: `Quantité : 2,5${NBSP}L` });
    const status = new Markup(renderToStaticMarkup(tree as ReactElement));
    expect(status.text("quantity-control-status")).toBe(`Quantité : 2,5${NBSP}L`);
  });

  it("announces the value in words the screen shows", () => {
    expect(quantityAnnouncementFr(q(250, "l"))).toBe(`Quantité : 2,5${NBSP}L`);
    expect(quantityAnnouncementFr(q(100))).toBe("Quantité : 1");
    expect(quantityAnnouncementFr(q(1200))).toBe("Quantité : 12");
  });

  it("makes every target at least 44 × 44 px", () => {
    const doc = render({ value: q(150, "l"), numberField: { onCommit: () => {} } });
    for (const id of ["quantity-control-less", "quantity-control-more"])
      expect(doc.attr(id, "class")).toContain("size-11");
    for (const id of [
      "quantity-control-unit-l",
      "quantity-control-other",
      "quantity-control-number",
    ])
      expect(doc.attr(id, "class")).toContain("min-h-11");
  });

  it("wraps under large text instead of pushing + off screen", () => {
    const doc = render();
    expect(doc.attr("quantity-control-steps", "class")).toContain("flex-wrap");
    expect(doc.attr("quantity-control-units", "class")).toContain("flex-wrap");
  });

  it("takes its test id", () => {
    expect(render({ testId: "fiche-quantity" }).has("fiche-quantity-more")).toBe(true);
  });
});

describe("shownUnits", () => {
  it("shows the put-forward units and keeps the rest behind « Autre unité »", () => {
    expect(shownUnits(LIQUID, "l", false)).toEqual({ chips: ["l", "cl", "ml"], more: true });
  });

  it("adds the current unit when it is not put forward", () => {
    expect(shownUnits(LIQUID, "kg", false)).toEqual({ chips: ["l", "cl", "ml", "kg"], more: true });
    expect(shownUnits({ putForward: ["l"], others: ["kg"] }, "kg", false)).toEqual({
      chips: ["l", "kg"],
      more: false,
    });
  });

  it("shows everything once expanded, each unit once", () => {
    expect(shownUnits({ putForward: ["l", "cl"], others: ["cl", "g"] }, "g", true)).toEqual({
      chips: ["l", "cl", "g"],
      more: false,
    });
  });
});

/**
 * Just enough of the static markup to query it in node (no DOM in this suite): elements by
 * data-testid, their attributes and text.
 */
class Markup {
  constructor(readonly html: string) {}

  private tag(testId: string): string | null {
    const match = new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`, "u").exec(this.html);
    return match ? match[0] : null;
  }

  has(testId: string): boolean {
    return this.tag(testId) !== null;
  }

  attr(testId: string, name: string): string | null {
    const tag = this.tag(testId);
    if (tag === null) throw new Error(`no element with data-testid ${testId}`);
    const match = new RegExp(`\\s${name}(?:="([^"]*)")?(?=[\\s/>])`, "u").exec(tag);
    return match ? decode(match[1] ?? "") : null;
  }

  text(testId: string): string {
    const match = new RegExp(
      `<([a-z]+)[^>]*data-testid="${testId}"[^>]*>([\\s\\S]*?)</\\1>`,
      "u",
    ).exec(this.html);
    if (!match) throw new Error(`no element with data-testid ${testId}`);
    return decode(match[2].replace(/<[^>]+>/gu, ""));
  }

  textById(id: string): string {
    const match = new RegExp(`<([a-z]+)[^>]*id="${id}"[^>]*>([\\s\\S]*?)</\\1>`, "u").exec(
      this.html,
    );
    if (!match) throw new Error(`no element with id ${id}`);
    return decode(match[2].replace(/<[^>]+>/gu, ""));
  }

  labelOf(testId: string): string {
    const id = this.attr(testId, "id");
    const match = new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`, "u").exec(
      this.html,
    );
    if (!match) throw new Error(`no label for ${testId}`);
    return decode(match[1].replace(/<[^>]+>/gu, ""));
  }

  count(tag: string): number {
    return this.html.match(new RegExp(`<${tag}[\\s>]`, "gu"))?.length ?? 0;
  }

  /** The unit chips in order: [label, aria-pressed]. */
  chips(): [string, string][] {
    return [
      ...this.html.matchAll(
        /<button[^>]*data-testid="[^"]*-unit-[a-z]+"[^>]*>([\s\S]*?)<\/button>/gu,
      ),
    ].map((match) => {
      const pressed = /aria-pressed="(\w+)"/u.exec(match[0])?.[1] ?? "";
      return [decode(match[1].replace(/<[^>]+>/gu, "")), pressed];
    });
  }

  order(testIds: string[]): boolean {
    const positions = testIds.map((id) => this.html.indexOf(`data-testid="${id}"`));
    return positions.every(
      (position, i) => position >= 0 && (i === 0 || position > positions[i - 1]),
    );
  }
}

function decode(text: string): string {
  return text
    .replace(/&amp;/gu, "&")
    .replace(/&quot;/gu, '"')
    .replace(/&#x27;/gu, "'")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&nbsp;/gu, NBSP);
}
