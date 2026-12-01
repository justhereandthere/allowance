// The two checks the server makes before it relays anything.
import { MsgSend } from "cosmjs-types/cosmos/bank/v1beta1/tx";
import { bech32ToHex } from "@qorechain/sdk";
import type { MessageSignature } from "@qorechain/qoresign";
import { inspectTransaction, verifyMessageWithChain } from "@qorechain/qoresign/network";
import { CHAIN_ID, REFUSALS, REST, RPC, VAULT_QOR } from "../src/lib/chain.js";
import { Refusal } from "./http.js";
import { fundUsed } from "./reads.js";

export const QOR_ADDR = /^qor1[02-9ac-hj-np-z]{38}$/;

export function evmOf(qor: string): `0x${string}` {
  if (!QOR_ADDR.test(qor)) throw new Refusal("That is not a qor1 account address.");
  return bech32ToHex(qor) as `0x${string}`;
}

/** Both halves of a QoreX message signature, against the key the signer registered on chain. */
export async function verifySigned(signer: string, text: string, sig: MessageSignature | undefined): Promise<`0x${string}`> {
  if (!sig?.pq?.signature || sig.signatureType !== "ml-dsa-87-hybrid") {
    throw new Refusal("The signature has no ML-DSA-87 half. Sign with QoreX on the testnet.", 400, "no-pq");
  }
  try {
    await verifyMessageWithChain({ rest: REST, chainId: CHAIN_ID, signer, data: text, signature: sig });
  } catch (e) {
    if ((e as { code?: string }).code === "KEY_NOT_REGISTERED") throw new Refusal(REFUSALS[5].detail, 422, "NoKey");
    throw new Refusal(`The signature does not verify: ${(e as Error).message}`, 422, "BadSignature");
  }
  return `0x${Buffer.from(sig.pq.signature, "base64").toString("hex")}` as `0x${string}`;
}

/**
 * A funding transfer must be committed, carry a verified ML-DSA-87 layer (a hybrid-signed QoreX
 * transfer), send uqor to the vault with the expected memo and, when `from` is given, come from that
 * account. Returns the amount, in the EVM lane's 18 decimals, and the hash as bytes32.
 */
export async function checkFunding(hash: string | undefined, memo: string, from?: string): Promise<{ credit: bigint; txHash: `0x${string}` }> {
  if (!hash || !/^(0x)?[0-9A-Fa-f]{64}$/.test(hash)) throw new Refusal("The funding transfer is missing.", 400, "fund");
  const txhash = hash.replace(/^0x/, "").toUpperCase();
  const txHash = `0x${txhash.toLowerCase()}` as `0x${string}`;
  if (await fundUsed(txHash)) throw new Refusal(REFUSALS[15].detail, 409, "FundAlreadyUsed");
  let tx;
  for (let i = 0; i < 10 && !tx; i++) {
    tx = await inspectTransaction({ rest: REST, rpc: RPC, txhash, chainId: CHAIN_ID }).catch(() => undefined);
    if (!tx) await new Promise((r) => setTimeout(r, 1500));
  }
  if (!tx) throw new Refusal("The transfer is not on chain yet. Wait a few seconds and try again.", 409, "fund");
  if (tx.code !== 0) throw new Refusal("The transfer failed on chain.", 422, "fund");
  if (tx.tier !== "pqc" || !tx.pqLayer.present || tx.pqLayer.verified !== true) {
    throw new Refusal("The transfer does not carry a verified ML-DSA-87 signature.", 422, "fund");
  }
  if (from && tx.signer?.address !== from) throw new Refusal("The funding must come from the account that signs the allowance.", 422, "fund");
  if (tx.memo !== memo) throw new Refusal("The transfer's memo does not name this allowance.", 422, "fund");
  const uqor = tx.messages
    .filter((m) => m.typeUrl === "/cosmos.bank.v1beta1.MsgSend")
    .map((m) => MsgSend.decode(Buffer.from(m.value, "base64")))
    .filter((m) => m.toAddress === VAULT_QOR)
    .flatMap((m) => m.amount)
    .filter((c) => c.denom === "uqor")
    .reduce((sum, c) => sum + BigInt(c.amount), 0n);
  if (uqor === 0n) throw new Refusal("The transfer sends nothing to the vault.", 422, "fund");
  return { credit: uqor * 10n ** 12n, txHash };
}
