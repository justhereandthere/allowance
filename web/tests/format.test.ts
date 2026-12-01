import { describe, expect, it } from "vitest";
import { QOR } from "../src/lib/chain.js";
import { ago, expirySoon, freshNonce, parseQor, qor, short, toUqor, until } from "../src/lib/format.js";

describe("QOR amounts", () => {
  it.each([
    [0n, "0"],
    [QOR, "1"],
    [QOR / 2n, "0.5"],
    [1_234_567n * 10n ** 12n, "1.234567"],
    [3n * QOR + 5n * 10n ** 16n, "3.05"],
    [1_000_000n * QOR, "1,000,000"],
  ])("%s wei reads as %s QOR", (wei, text) => expect(qor(wei)).toBe(text));

  it.each([
    ["1", QOR],
    ["0.5", QOR / 2n],
    ["2.25", 2n * QOR + QOR / 4n],
    ["1,000", 1000n * QOR],
    [" 3 ", 3n * QOR],
    ["0.000001", 10n ** 12n],
  ])("parses %j", (text, wei) => expect(parseQor(text)).toBe(wei));

  it.each(["", "abc", "-1", "1.2345678", "1e3", ".5", "1..2"])("refuses %j", (text) => expect(parseQor(text)).toBeNull());

  it("converts to uqor for native transfers", () => {
    expect(toUqor(QOR)).toBe(1_000_000n);
    expect(toUqor(QOR / 2n)).toBe(500_000n);
  });
});

describe("text helpers", () => {
  it("shortens addresses", () => {
    expect(short("qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345", 10, 6)).toBe("qor1drjmey…c40345");
    expect(short("qor1abc")).toBe("qor1abc");
  });
  it.each([
    [30, "30s ago"],
    [600, "10m ago"],
    [7200, "2h ago"],
    [172800, "2d ago"],
  ])("%i seconds ago reads %s", (s, t) => expect(ago(1000 - s, 1000)).toBe(t));
  it.each([
    [7 * 86400, "in 7 days"],
    [86400, "in 1 day"],
    [3 * 3600, "in 3 hours"],
    [600, "in 10 minutes"],
    [-5, "in 1 minute"],
  ])("%i seconds ahead reads %s", (s, t) => expect(until(1000 + s, 1000)).toBe(t));
});

describe("requests", () => {
  it("makes fresh 32-byte nonces", () => {
    const a = freshNonce();
    expect(a).toMatch(/^0x[0-9a-f]{64}$/);
    expect(freshNonce()).not.toBe(a);
  });
  it("expires requests in 30 minutes, inside the vault's one-hour window", () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const e = expirySoon();
    expect(e - now).toBeGreaterThanOrEqual(1799n);
    expect(e - now).toBeLessThanOrEqual(3600n);
  });
});
