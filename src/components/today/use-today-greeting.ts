"use client";

import { useSyncExternalStore } from "react";

import { greetingFor, type TodayGreeting } from "@/application/today/greeting";

/** Re-read the clock every minute and when the app comes back to the foreground. */
const TICK_MS = 60_000;

let cached: TodayGreeting | null = null;

function snapshot(): TodayGreeting {
  const next = greetingFor(Date.now());
  if (cached === null || cached.dateKey !== next.dateKey || cached.part !== next.part) {
    cached = next;
  }
  return cached;
}

function subscribe(onChange: () => void): () => void {
  const check = () => {
    const before = cached;
    if (snapshot() !== before) onChange();
  };
  const timer = window.setInterval(check, TICK_MS);
  document.addEventListener("visibilitychange", check);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
  };
}

/**
 * The day and « Bonjour » / « Bonsoir » on the Europe/Paris clock (016 US7). Null while the
 * page is prerendered (no clock on the server), so hydration never disagrees with it.
 */
export function useTodayGreeting(): TodayGreeting | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
