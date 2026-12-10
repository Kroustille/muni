import { describe, expect, it } from "vitest";
import { allowEveryone, createEmailAllowlist } from "../../src/application/auth/email-allowlist";

describe("email allowlist", () => {
  it("lets everyone in when no list is configured", () => {
    expect(createEmailAllowlist(undefined).allows("anyone@example.test")).toBe(true);
    expect(createEmailAllowlist([]).allows("anyone@example.test")).toBe(true);
    expect(allowEveryone.allows("anyone@example.test")).toBe(true);
  });

  it("lets in only the listed emails", () => {
    const allowlist = createEmailAllowlist(["ada@example.test", "grace@example.test"]);

    expect(allowlist.allows("ada@example.test")).toBe(true);
    expect(allowlist.allows("grace@example.test")).toBe(true);
    expect(allowlist.allows("mallory@example.test")).toBe(false);
  });

  it("compares case-insensitively, ignoring surrounding spaces", () => {
    const allowlist = createEmailAllowlist([" Ada@Example.test "]);

    expect(allowlist.allows("  ADA@example.TEST ")).toBe(true);
  });

  it("matches whole addresses only (no substring or plus-tag match)", () => {
    const allowlist = createEmailAllowlist(["ada@example.test"]);

    expect(allowlist.allows("ada@example.test.evil")).toBe(false);
    expect(allowlist.allows("xada@example.test")).toBe(false);
    expect(allowlist.allows("ada+x@example.test")).toBe(false);
  });
});
