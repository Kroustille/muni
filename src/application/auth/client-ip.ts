/**
 * Client address for per-IP rate limits, only ever read behind a trusted reverse proxy
 * (`TRUST_PROXY`): Caddy appends the peer address it saw as the rightmost X-Forwarded-For
 * entry, while every entry to its left came from the client and can be forged.
 */

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_CHARS = /^[0-9a-f:.]+$/;
/** Longest textual IPv6 form (with an embedded IPv4). */
const MAX_IP_LENGTH = 45;

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. */
function ipv6Groups(ip: string): string[] | null {
  if (!ip.includes(":") || !IPV6_CHARS.test(ip)) return null;
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const split = (part: string) => (part === "" ? [] : part.split(":"));
  const head = split(halves[0]);
  const tail = halves.length === 2 ? split(halves[1]) : [];
  const last = (tail.length > 0 ? tail : head).at(-1);
  // An embedded IPv4 (::ffff:203.0.113.7) fills the last two groups.
  const embeddedV4 = last !== undefined && last.includes(".");
  if (embeddedV4 && !IPV4.test(last)) return null;
  const explicit = head.length + tail.length + (embeddedV4 ? 1 : 0);
  const missing = 8 - explicit;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  const lastIndex = groups.length - 1;
  const valid = groups.every(
    (group, index) => (embeddedV4 && index === lastIndex) || /^[0-9a-f]{1,4}$/.test(group),
  );
  return valid ? groups : null;
}

function isIp(ip: string): boolean {
  return IPV4.test(ip) || ipv6Groups(ip) !== null;
}

/** Rightmost X-Forwarded-For entry when it is an IP address; null otherwise. */
export function clientIpFromForwardedFor(header: string | null | undefined): string | null {
  if (!header) return null;
  const entries = header
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  const last = entries.at(-1)?.toLowerCase();
  if (last === undefined || last.length > MAX_IP_LENGTH) return null;
  return isIp(last) ? last : null;
}

/**
 * Rate-limit bucket of an address: IPv4 as is, IPv6 by its /64 network (what one subscriber
 * gets, so rotating the low bits does not buy a fresh budget).
 */
export function ipRateLimitKey(ip: string): string {
  const groups = ipv6Groups(ip.toLowerCase());
  if (groups === null) return ip;
  const last = groups.at(-1) as string;
  const mapped =
    last.includes(".") &&
    groups.slice(0, -2).every((g) => /^0+$/.test(g)) &&
    groups.at(-2) === "ffff";
  if (mapped) return last;
  const network = groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16));
  return `${network.join(":")}::/64`;
}
