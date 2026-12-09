/**
 * Open sheets, bottom to top. Sheets can stack (quick-add → catalog search → preview); only the
 * top-most one reacts to Escape and traps Tab.
 */
const stack: string[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of [...listeners]) listener();
}

export function pushSheet(id: string): void {
  if (stack.includes(id)) return;
  stack.push(id);
  notify();
}

export function popSheet(id: string): void {
  const index = stack.lastIndexOf(id);
  if (index === -1) return;
  stack.splice(index, 1);
  notify();
}

export function isTopSheet(id: string): boolean {
  return stack.length > 0 && stack[stack.length - 1] === id;
}

export function openSheetCount(): number {
  return stack.length;
}

/** Follows sheets opening and closing (e.g. celebrations wait while one is open). */
export function subscribeSheetStack(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function __resetSheetStackForTests(): void {
  stack.length = 0;
}
