import { describe, expect, it } from "vitest";
import { changeRequest, closeRequest, openRequest, payRequest } from "../server/parse.js";

const A = "qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345";
const B = "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j";
const N = "0x" + "ab".repeat(32);
const open = { owner: A, spender: B, limit: "1000000000000000000", perPayment: "0", period: 1, recipients: [], nonce: N, expiry: "1796130232" };

describe("request parsing", () => {
  it("turns an open request into the vault's types", () => {
    const r = openRequest(open);
    expect(r).toMatchObject({ owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d", limit: 10n ** 18n, period: 1, recipients: [], nonce: N, expiry: 1796130232n });
  });
  it("converts named recipients to EVM addresses", () => {
    expect(openRequest({ ...open, recipients: [A] }).recipients).toEqual(["0x68e5bc90e79fdb8a084b20161047939e1104950d"]);
  });
  it.each([
    ["a non-qor1 owner", { owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d" }],
    ["a negative limit", { limit: "-1" }],
    ["a decimal limit", { limit: "1.5" }],
    ["a period of a year", { period: 3 }],
    ["four recipients", { recipients: [A, A, A, A] }],
    ["a short nonce", { nonce: "0x1234" }],
    ["an uppercase nonce", { nonce: "0x" + "AB".repeat(32) }],
  ])("refuses %s", (_what, over) => expect(() => openRequest({ ...open, ...over })).toThrow());

  it("parses a payment", () => {
    expect(payRequest({ id: "1", to: B, amount: "300000000000000000", nonce: N, expiry: "1" })).toMatchObject({ id: 1n, amount: 3n * 10n ** 17n });
  });
  it("refuses a payment to a 0x address (qor1 only)", () => {
    expect(() => payRequest({ id: "1", to: "0x98a4f6b59983bf70c670ccfd2a0b9f7c26017aed", amount: "1", nonce: N, expiry: "1" })).toThrow();
  });
  it("parses a change and defaults frozen to false", () => {
    const c = changeRequest({ id: "2", limit: "1", perPayment: "0", period: 0, recipients: [], nonce: N, expiry: "1" });
    expect(c.frozen).toBe(false);
    expect(changeRequest({ id: "2", limit: "1", period: 0, frozen: true, nonce: N, expiry: "1" }).frozen).toBe(true);
  });
  it("parses a close", () => {
    expect(closeRequest({ id: "7", nonce: N, expiry: "9" })).toEqual({ id: 7n, nonce: N, expiry: 9n });
  });
});
