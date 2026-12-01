import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REFUSALS, VAULT, VAULT_QOR, explorerAddress, explorerTx, fundMemo, topUpMemo } from "../src/lib/chain.js";
import { isQor, jsonSafe, toEvm, toQor } from "../src/lib/read.js";

describe("refusals", () => {
  it("match AllowanceVault.Refusal one for one, in order", () => {
    const sol = readFileSync(new URL("../../contracts/src/AllowanceVault.sol", import.meta.url), "utf8");
    const body = sol.match(/enum Refusal \{([\s\S]*?)\}/)![1];
    const names = body.split("\n").map((l) => l.replace(/\/\/.*$/, "").trim().replace(/,$/, "")).filter(Boolean);
    expect(REFUSALS.map((r) => r.code)).toEqual(names);
  });
  it.each(REFUSALS.map((r) => [r.code, r]))("%s explains itself", (_c, r) => {
    expect(r.title.length).toBeGreaterThan(5);
    expect(r.detail.endsWith(".")).toBe(true);
  });
});

describe("memos", () => {
  it("name the request or the allowance and fit QoreX's 256 bytes", () => {
    expect(fundMemo("0xd9967d9e6065aa5bd5596027c3ab6782fd023a10a36ab83ef2e23cd59d8161d8")).toBe("Allowance fund · request d9967d9e6065");
    expect(topUpMemo(2n)).toBe("Allowance top-up · #2");
    expect(new TextEncoder().encode(fundMemo("0x" + "f".repeat(64))).length).toBeLessThanOrEqual(256);
  });
});

describe("addresses", () => {
  it("the vault is the same 20 bytes in both encodings", () => {
    expect(toEvm(VAULT_QOR)).toBe(VAULT.toLowerCase());
    expect(toQor(VAULT.toLowerCase() as `0x${string}`)).toBe(VAULT_QOR);
  });
  it.each([
    ["qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345", true],
    ["qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40346", false],
    ["0x68e5bc90e79fdb8a084b20161047939e1104950d", false],
    ["cosmos1drjmey88nldc5zztyqtpq3unncgsf9gdc40345", false],
    ["", false],
  ])("isQor(%j) is %s", (a, ok) => expect(isQor(a)).toBe(ok));
  it("links to the testnet explorer", () => {
    expect(explorerTx("0xeff2e65c1a")).toBe("https://explore.qore.network/tx/EFF2E65C1A?network=testnet");
    expect(explorerAddress(VAULT_QOR)).toContain("network=testnet");
  });
  it("sends bigints to the API as strings", () => {
    expect(jsonSafe({ a: 1n, b: [2n] })).toEqual({ a: "1", b: ["2"] });
  });
});
