import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { beforeEach, describe, expect, it, vi } from "vitest";

const M = vi.hoisted(() => ({ inspect: vi.fn(), used: vi.fn(async () => false), verify: vi.fn(async () => ({ possessionProven: true })) }));
vi.mock("@qorechain/qoresign/network", () => ({ inspectTransaction: M.inspect, verifyMessageWithChain: M.verify }));
vi.mock("../server/reads.js", () => ({ fundUsed: M.used }));

import { VAULT_QOR, fundMemo } from "../src/lib/chain.js";
import { checkFunding, evmOf, verifySigned } from "../server/checks.js";

const OWNER = "qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345";
const HASH = "EFF2E65C1A403AEE3ADFE18FF19DA92D4899493789037FD0D3991F4C0BA69355";
const MEMO = fundMemo("0x" + "ab".repeat(32));
const send = (to: string, uqor: string) => ({
  typeUrl: "/cosmos.bank.v1beta1.MsgSend",
  value: Buffer.from(MsgSend.encode(MsgSend.fromPartial({ fromAddress: OWNER, toAddress: to, amount: [{ denom: "uqor", amount: uqor }] })).finish()).toString("base64"),
});
const tx = (o: Record<string, unknown> = {}) => ({
  code: 0,
  tier: "pqc",
  pqLayer: { present: true, verified: true },
  signer: { address: OWNER },
  memo: MEMO,
  messages: [send(VAULT_QOR, "2000000")],
  ...o,
});

beforeEach(() => {
  M.inspect.mockReset();
  M.used.mockReset();
  M.used.mockResolvedValue(false);
  M.verify.mockReset();
  M.verify.mockResolvedValue({ possessionProven: true });
});

describe("funding transfers", () => {
  it("credits the uqor sent to the vault, in 18 decimals, with the hash as bytes32", async () => {
    M.inspect.mockResolvedValue(tx());
    const r = await checkFunding(HASH, MEMO, OWNER);
    expect(r.credit).toBe(2n * 10n ** 18n);
    expect(r.txHash).toBe(`0x${HASH.toLowerCase()}`);
  });
  it("counts only what went to the vault", async () => {
    M.inspect.mockResolvedValue(tx({ messages: [send(VAULT_QOR, "1000000"), send("qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j", "9000000")] }));
    expect((await checkFunding(HASH, MEMO, OWNER)).credit).toBe(10n ** 18n);
  });
  it.each([
    ["a classical-only transfer", { tier: "classical" }, /verified ML-DSA-87/],
    ["an unverified post-quantum layer", { pqLayer: { present: true, verified: false } }, /verified ML-DSA-87/],
    ["a failed transfer", { code: 5 }, /failed on chain/],
    ["someone else's transfer", { signer: { address: "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j" } }, /must come from/],
    ["another memo", { memo: "hello" }, /memo/],
    ["nothing sent to the vault", { messages: [send("qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j", "5000000")] }, /nothing to the vault/],
  ])("refuses %s", async (_w, over, msg) => {
    M.inspect.mockResolvedValue(tx(over));
    await expect(checkFunding(HASH, MEMO, OWNER)).rejects.toThrow(msg);
  });
  it("refuses a transfer the vault already counted", async () => {
    M.used.mockResolvedValue(true);
    await expect(checkFunding(HASH, MEMO, OWNER)).rejects.toThrow(/funds an allowance once/);
    expect(M.inspect).not.toHaveBeenCalled();
  });
  it("refuses a missing or malformed hash", async () => {
    await expect(checkFunding(undefined, MEMO)).rejects.toThrow(/missing/);
    await expect(checkFunding("xyz", MEMO)).rejects.toThrow(/missing/);
  });
  it("accepts a top-up from anyone when no sender is required", async () => {
    M.inspect.mockResolvedValue(tx({ signer: { address: "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j" } }));
    expect((await checkFunding(HASH, MEMO)).credit).toBe(2n * 10n ** 18n);
  });
});

describe("signatures", () => {
  const sig = { signatureType: "ml-dsa-87-hybrid", classical: { keyType: "secp256k1", publicKey: "A", signature: "B" }, pq: { algorithmId: 1, signature: Buffer.from([0xde, 0xad]).toString("base64") } } as never;
  it("returns the ML-DSA-87 half as hex for the vault", async () => {
    expect(await verifySigned(OWNER, "text", sig)).toBe("0xdead");
  });
  it("refuses a classical-only signature", async () => {
    await expect(verifySigned(OWNER, "text", { signatureType: "secp256k1" } as never)).rejects.toMatchObject({ code: "no-pq" });
  });
  it("explains an account without a key", async () => {
    M.verify.mockRejectedValue(Object.assign(new Error("x"), { code: "KEY_NOT_REGISTERED" }));
    await expect(verifySigned(OWNER, "text", sig)).rejects.toMatchObject({ code: "NoKey" });
  });
  it("refuses a signature that does not verify", async () => {
    M.verify.mockRejectedValue(new Error("bad"));
    await expect(verifySigned(OWNER, "text", sig)).rejects.toMatchObject({ code: "BadSignature" });
  });
  it("evmOf refuses anything but qor1", () => {
    expect(() => evmOf("0x68e5bc90e79fdb8a084b20161047939e1104950d")).toThrow();
    expect(evmOf(OWNER)).toBe("0x68e5bc90e79fdb8a084b20161047939e1104950d");
  });
});
