/**
 * Who may create an account (`ALLOWED_EMAILS`). Existing accounts always sign in; the list
 * only gates sign-up and the sending of magic links.
 */
export type EmailAllowlist = {
  allows(email: string): boolean;
};

const normalize = (email: string): string => email.trim().toLowerCase();

export const allowEveryone: EmailAllowlist = { allows: () => true };

/** No list, or an empty one, lets everyone in (dev and e2e). */
export function createEmailAllowlist(emails: readonly string[] | undefined): EmailAllowlist {
  if (emails === undefined || emails.length === 0) return allowEveryone;
  const allowed = new Set(emails.map(normalize));
  return { allows: (email) => allowed.has(normalize(email)) };
}
