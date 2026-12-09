/**
 * Open sheets, bottom to top. Sheets can stack (quick-add → catalog search → preview); only the
 * top-most one reacts to Escape and traps Tab.
 */
const stack: string[] = [];

export function pushSheet(id: string): void {
  if (!stack.includes(id)) stack.push(id);
}

export function popSheet(id: string): void {
  const index = stack.lastIndexOf(id);
  if (index !== -1) stack.splice(index, 1);
}

export function isTopSheet(id: string): boolean {
  return stack.length > 0 && stack[stack.length - 1] === id;
}

export function openSheetCount(): number {
  return stack.length;
}

export function __resetSheetStackForTests(): void {
  stack.length = 0;
}
