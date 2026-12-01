// The demo owner: a server-held account that gives any visitor a small allowance to try. It funds the
// allowance with a real hybrid-signed transfer and signs the allowance text with its own ML-DSA-87 key,
// exactly as a person would in QoreX, so the vault checks it the same way.
import { StargateClient } from "@cosmjs/stargate";
import { mldsa87 } from "@qorechain/pqc";
import { EthNativeSigner, deriveUnifiedAccount, msg, type UnifiedAccount } from "@qorechain/sdk";
import { CHAIN_ID, REST, RPC, VAULT_QOR } from "../src/lib/chain.js";
import { demoMnemonic } from "./env.js";
import { accountSequence } from "./relayer.js";

let cached: Promise<UnifiedAccount> | undefined;
export const demoOwner = () => (cached ??= deriveUnifiedAccount(demoMnemonic(), 0));

/** ML-DSA-87 over QoreSign message-signing v1: "qorechain-msg-v1|" + chain id + "|" + text. */
export async function demoSign(text: string): Promise<`0x${string}`> {
  const acc = await demoOwner();
  const bytes = new TextEncoder().encode(`qorechain-msg-v1|${CHAIN_ID}|${text}`);
  const secret = (acc.pqc as unknown as { secretKey: Uint8Array }).secretKey;
  return `0x${Buffer.from(mldsa87.sign(secret, bytes)).toString("hex")}` as `0x${string}`;
}

/** A hybrid-signed transfer from the demo owner into the vault. */
export async function demoFund(uqor: bigint, memo: string): Promise<string> {
  const acc = await demoOwner();
  const { accountNumber, sequence } = await accountSequence(acc.cosmos);
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await new EthNativeSigner(acc, { signMode: "hybrid", rest: REST }).signAndBroadcast(transport, {
      chainId: CHAIN_ID,
      accountNumber,
      sequence,
      fee: { amount: [{ denom: "uqor", amount: "60000" }], gas: "400000" },
      messages: [msg.bank.send({ fromAddress: acc.cosmos, toAddress: VAULT_QOR, amount: [{ denom: "uqor", amount: uqor.toString() }] })],
      memo,
    });
    return res.transactionHash;
  } finally {
    transport.disconnect();
  }
}
