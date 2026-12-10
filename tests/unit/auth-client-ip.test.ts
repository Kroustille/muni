import { describe, expect, it } from "vitest";
import { clientIpFromForwardedFor, ipRateLimitKey } from "../../src/application/auth/client-ip";

describe("clientIpFromForwardedFor", () => {
  it("takes the rightmost entry: the address the trusted proxy appended", () => {
    expect(clientIpFromForwardedFor("198.51.100.9, 10.0.0.1, 203.0.113.7")).toBe("203.0.113.7");
    expect(clientIpFromForwardedFor("203.0.113.7")).toBe("203.0.113.7");
  });

  it("ignores a spoofed leftmost value sent by the client", () => {
    expect(clientIpFromForwardedFor("1.1.1.1,203.0.113.7")).toBe("203.0.113.7");
  });

  it("trims spaces and skips empty trailing entries", () => {
    expect(clientIpFromForwardedFor("  203.0.113.7  ,  ")).toBe("203.0.113.7");
  });

  it("accepts IPv6 addresses, lowercased", () => {
    expect(clientIpFromForwardedFor("2001:DB8::1")).toBe("2001:db8::1");
  });

  it.each([
    null,
    undefined,
    "",
    " , ",
    "not-an-ip",
    "1.2.3",
    "999.1.1.1",
    "1.2.3.4:5678",
    "a".repeat(80),
  ])("returns null for %j", (header) => {
    expect(clientIpFromForwardedFor(header)).toBeNull();
  });
});

describe("ipRateLimitKey", () => {
  it("keeps an IPv4 address as is", () => {
    expect(ipRateLimitKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("reduces an IPv6 address to its /64 network", () => {
    expect(ipRateLimitKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(ipRateLimitKey("2001:0db8:0001:0002::9")).toBe("2001:db8:1:2::/64");
    expect(ipRateLimitKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipRateLimitKey("::1")).toBe("0:0:0:0::/64");
  });

  it("treats an IPv4-mapped IPv6 address as its IPv4", () => {
    expect(ipRateLimitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
});
