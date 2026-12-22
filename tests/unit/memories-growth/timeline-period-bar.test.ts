import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { periodHolding } from "@/application/recap/period";
import {
  periodHeard,
  TimelinePeriodBar,
  TimelinePeriodBarView,
} from "@/components/memories/timeline-period-bar";
import type { RecapPeriod, RecapPeriodGranularity } from "@/domain/recap";

/** 027 T2725 (FR-012 to FR-015, FR-026): the period choice of the Fil de vie. */

const TODAY = "2026-12-22";
const NOVEMBER = periodHolding("2026-11-15", "month");

function view(period: RecapPeriod) {
  const onChange = vi.fn<(next: RecapPeriod) => void>();
  const onOpenJump = vi.fn();
  const tree = TimelinePeriodBarView({
    period,
    today: TODAY,
    onChange,
    onOpenJump,
    announcement: "",
  });
  return { tree, onChange, onOpenJump };
}

type Element = ReactElement<Record<string, unknown>>;

function find(node: ReactNode, testId: string): Element | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = find(child as ReactNode, testId);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return null;
  if (node.props["data-testid"] === testId) return node;
  return find(node.props.children as ReactNode, testId);
}

const part = (tree: ReactNode, testId: string) => {
  const found = find(tree, testId);
  if (!found) throw new Error(`no element with data-testid ${testId}`);
  return found.props;
};
const call = (props: Record<string, unknown>, handler: string, ...args: unknown[]) =>
  (props[handler] as (...a: unknown[]) => void)(...args);

const html = (period: RecapPeriod) =>
  renderToStaticMarkup(
    createElement(TimelinePeriodBar, {
      period,
      today: TODAY,
      onChange: () => {},
      onOpenJump: () => {},
    }),
  );
const tag = (markup: string, attribute: string) =>
  new RegExp(`<[a-z0-9]+[^>]*${attribute}[^>]*>`, "u").exec(markup)?.[0] ?? "";

describe("TimelinePeriodBar: the period", () => {
  it("carries its first and last day", () => {
    const bar = tag(html(NOVEMBER), 'data-testid="timeline-period"');
    expect(bar).toContain('data-start="2026-11-01"');
    expect(bar).toContain('data-end="2026-11-30"');
  });

  it("offers the four granularities", () => {
    const { tree } = view(NOVEMBER);
    const select = part(tree, "timeline-period-granularity");
    expect(select.value).toBe("month");
    expect((select.options as { label: string }[]).map(({ label }) => label)).toEqual([
      "Jour",
      "Semaine",
      "Mois",
      "Année",
    ]);
  });

  it("keeps the place when the granularity changes (FR-014)", () => {
    const { tree, onChange } = view(periodHolding("2025-06-01", "year"));
    call(part(tree, "timeline-period-granularity"), "onChange", { target: { value: "month" } });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(periodHolding("2025-12-31", "month"));
  });

  it("names the label's button with what it opens", () => {
    const { tree, onOpenJump } = view(NOVEMBER);
    const label = part(tree, "timeline-period-label");
    expect(label["aria-label"]).toBe("Novembre 2026, aller à…");
    call(label, "onClick");
    expect(onOpenJump).toHaveBeenCalledOnce();
    expect(html(NOVEMBER)).toContain(">Novembre 2026<");
  });
});

describe("TimelinePeriodBar: ◀ and ▶", () => {
  it("steps back and forward", () => {
    const { tree, onChange } = view(NOVEMBER);
    call(part(tree, "timeline-period-prev"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(periodHolding("2026-10-31", "month"));
    call(part(tree, "timeline-period-next"), "onClick");
    expect(onChange).toHaveBeenLastCalledWith(periodHolding("2026-12-01", "month"));
    expect(part(tree, "timeline-period-prev").label).toBe("Période précédente");
    expect(part(tree, "timeline-period-next").label).toBe("Période suivante");
  });

  it.each(["day", "week", "month", "year"] satisfies RecapPeriodGranularity[])(
    "disables ▶ on the current %s, without taking the focus away",
    (granularity) => {
      const { tree, onChange } = view(periodHolding(TODAY, granularity));
      const next = part(tree, "timeline-period-next");
      expect(next["aria-disabled"]).toBe(true);
      // `disabled` would drop the focus of whoever just stepped here (FR-026).
      expect(next.disabled).toBeUndefined();
      call(next, "onClick");
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  it("leaves ▶ usable on a past period", () => {
    expect(part(view(NOVEMBER).tree, "timeline-period-next")["aria-disabled"]).toBe(false);
  });
});

describe("TimelinePeriodBar: « Aujourd'hui » and « Hier »", () => {
  it("shows them for a day only", () => {
    for (const granularity of ["week", "month", "year"] as const) {
      const { tree } = view(periodHolding(TODAY, granularity));
      expect(find(tree, "timeline-period-today")).toBeNull();
      expect(find(tree, "timeline-period-yesterday")).toBeNull();
    }
  });

  it("goes to that day, and tells which one shows", () => {
    const { tree, onChange } = view(periodHolding("2026-12-21", "day"));
    const [today, yesterday] = ["timeline-period-today", "timeline-period-yesterday"].map((id) =>
      part(tree, id),
    );
    expect([today!.selected, yesterday!.selected]).toEqual([false, true]);
    call(today!, "onClick");
    expect(onChange).toHaveBeenLastCalledWith(periodHolding(TODAY, "day"));
    call(yesterday!, "onClick");
    expect(onChange).toHaveBeenLastCalledWith(periodHolding("2026-12-21", "day"));
  });
});

describe("TimelinePeriodBar: the announcement (FR-026)", () => {
  it("says nothing when the page opens", () => {
    expect(html(NOVEMBER)).toMatch(/<p role="status"[^>]*><\/p>/u);
  });

  it("names the new period after a change, the first one included when it comes back", () => {
    const opened = { label: "Novembre 2026", text: "" };
    expect(periodHeard(opened, "Novembre 2026")).toBe(opened);
    const changed = periodHeard(opened, "Semaine du 23 novembre 2026");
    expect(changed.text).toBe("Période : semaine du 23 novembre 2026");
    expect(periodHeard(changed, "Novembre 2026").text).toBe("Période : novembre 2026");
  });
});
