import { beforeEach, describe, expect, it, vi } from "vitest";

const C = vi.hoisted(() => ({
  check: 0,
  relay: vi.fn(async (_fn: string, _args: unknown[]) => ({ hash: "0xabc", block: 1n, id: 9n })),
  window: vi.fn(async () => ({})),
  verify: vi.fn(async () => "0xdead"),
  funding: vi.fn(async () => ({ credit: 2n * 10n ** 18n, txHash: "0x" + "1".repeat(64) })),
  allowance: { owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d", closed: false } as Record<string, unknown>,
}));
vi.mock("../server/reads.js", () => ({
  openMessage: vi.fn(async () => "open text"),
  payMessage: vi.fn(async () => "pay text"),
  changeMessage: vi.fn(async () => "change text"),
  closeMessage: vi.fn(async () => "close text"),
  checkOpen: vi.fn(async () => C.check),
  checkPay: vi.fn(async () => C.check),
  checkChange: vi.fn(async () => C.check),
  checkClose: vi.fn(async () => C.check),
  allowanceOf: vi.fn(async () => [C.allowance, []]),
}));
vi.mock("../server/relayer.js", () => ({ relay: C.relay, ensureWindow: C.window, RelayRefused: class extends Error {} }));
vi.mock("../server/checks.js", async (orig) => ({ ...(await orig<typeof import("../server/checks.js")>()), verifySigned: C.verify, checkFunding: C.funding }));

import { POST as open } from "../api/open.js";
import { POST as pay } from "../api/pay.js";
import { POST as change } from "../api/change.js";
import { POST as close } from "../api/close.js";
import { POST as topup } from "../api/topup.js";

const A = "qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345";
const B = "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j";
const N = "0x" + "ab".repeat(32);
const SIG = { signatureType: "ml-dsa-87-hybrid" };
const call = (fn: (r: Request) => Promise<Response>, body: object) => fn(new Request("https://a.test/api", { method: "POST", body: JSON.stringify(body) }));
const lines = async (r: Response) => (await r.text()).trim().split("\n").map((l) => JSON.parse(l));

beforeEach(() => {
  C.check = 0;
  C.relay.mockClear();
  C.funding.mockClear();
  C.allowance = { owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d", closed: false };
});

const payBody = { request: { id: "1", to: B, amount: "300000000000000000", nonce: N, expiry: "9999999999" }, signer: A, signature: SIG };
const openBody = { request: { owner: A, spender: B, limit: "1000000000000000000", period: 1, recipients: [], nonce: N, expiry: "9999999999" }, signer: A, signature: SIG, fundTx: "F".repeat(64) };

describe("pay", () => {
  it("streams each step and relays the payment", async () => {
    const l = await lines(await call(pay, payBody));
    expect(l.map((x) => x.step)).toEqual(["read", "offchain", "dryrun", "window", "write", "done"]);
    expect(C.relay).toHaveBeenCalledWith("pay", expect.any(Array));
    expect(l.at(-1)).toMatchObject({ tx: "0xabc", amount: "300000000000000000" });
  });
  it.each([
    [9, "OverLimit"],
    [10, "OverPaymentCap"],
    [11, "RecipientNotAllowed"],
    [8, "Frozen"],
    [7, "BadSignature"],
  ])("a dry-run refusal %i (%s) never reaches the relayer", async (code, name) => {
    C.check = code;
    const end = (await lines(await call(pay, payBody))).at(-1);
    expect(end).toMatchObject({ step: "error", at: "dryrun", code: name });
    expect(C.relay).not.toHaveBeenCalled();
  });
  it("refuses a malformed request before anything else", async () => {
    const end = (await lines(await call(pay, { ...payBody, request: { ...payBody.request, amount: "lots" } }))).at(-1);
    expect(end).toMatchObject({ step: "error", at: "read" });
  });
});

describe("open", () => {
  it("checks the funding transfer against this request's memo and the signer", async () => {
    await lines(await call(open, openBody));
    expect(C.funding).toHaveBeenCalledWith("F".repeat(64), "Allowance fund · request abababababab", A);
  });
  it("relays open with the credit and returns the new id", async () => {
    const end = (await lines(await call(open, openBody))).at(-1);
    expect(end).toMatchObject({ step: "done", id: "9", credit: "2000000000000000000" });
    expect(C.relay.mock.calls[0][0]).toBe("open");
  });
  it("does not relay a bad rule", async () => {
    C.check = 14;
    expect((await lines(await call(open, openBody))).at(-1)).toMatchObject({ code: "BadRule" });
    expect(C.relay).not.toHaveBeenCalled();
  });
});

describe("owner actions", () => {
  it("relays a signed rule change", async () => {
    const end = (await lines(await call(change, { request: { id: "1", limit: "1", period: 0, frozen: true, nonce: N, expiry: "9" }, signer: A, signature: SIG }))).at(-1);
    expect(end.step).toBe("done");
    expect(C.relay.mock.calls[0][0]).toBe("change");
  });
  it("refuses a change signed by anyone else", async () => {
    C.check = 7;
    expect((await lines(await call(change, { request: { id: "1", limit: "1", period: 0, nonce: N, expiry: "9" }, signer: B, signature: SIG }))).at(-1)).toMatchObject({ code: "BadSignature" });
  });
  it("relays a signed close", async () => {
    expect((await lines(await call(close, { request: { id: "1", nonce: N, expiry: "9" }, signer: A, signature: SIG }))).at(-1).step).toBe("done");
  });
});

describe("top up", () => {
  it("credits the transfer to the allowance its memo names", async () => {
    const end = (await lines(await call(topup, { id: "2", fundTx: "F".repeat(64) }))).at(-1);
    expect(end.step).toBe("done");
    expect(C.funding).toHaveBeenCalledWith("F".repeat(64), "Allowance top-up · #2");
    expect(C.relay).toHaveBeenCalledWith("topUp", [2n, 2n * 10n ** 18n, "0x" + "1".repeat(64)]);
  });
  it("refuses a closed allowance", async () => {
    C.allowance = { owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d", closed: true };
    expect((await lines(await call(topup, { id: "2", fundTx: "F".repeat(64) }))).at(-1)).toMatchObject({ code: "NoAllowance" });
  });
  it("refuses a missing id", async () => {
    expect((await lines(await call(topup, { fundTx: "F".repeat(64) }))).at(-1).step).toBe("error");
  });
});
