import type { CelebrationClock } from "@/application/ports/celebrations";

/** Manual clock: timers fire only when the test advances time. */
export function createFakeClock(start = 0) {
  let now = start;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void }>();

  const clock: CelebrationClock = {
    now: () => now,
    setTimeout(callback, ms) {
      const id = nextId++;
      timers.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout(handle) {
      timers.delete(handle as number);
    },
  };

  function advance(ms: number): void {
    const until = now + ms;
    for (;;) {
      let due: [number, { at: number; callback: () => void }] | undefined;
      for (const entry of timers) {
        if (entry[1].at <= until && (due === undefined || entry[1].at < due[1].at)) due = entry;
      }
      if (due === undefined) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].callback();
    }
    now = until;
  }

  return { clock, advance, pendingTimers: () => timers.size };
}

export function createMemorySeenStore() {
  const keys = new Set<string>();
  return {
    keys,
    store: {
      has: (key: string) => keys.has(key),
      add: (key: string) => {
        keys.add(key);
      },
      delete: (key: string) => {
        keys.delete(key);
      },
    },
  };
}
