// The spender pays from the allowance: one signed message, checked twice, then relayed.
import type { MessageSignature } from "@qorechain/qoresign";
import { verifySigned } from "../server/checks.js";
import { dryRunThenRelay } from "../server/flow.js";
import { payRequest } from "../server/parse.js";
import { checkPay, payMessage } from "../server/reads.js";
import { stepStream } from "../server/stream.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { request?: Record<string, unknown>; signer?: string; signature?: MessageSignature };
  return stepStream(async (emit) => {
    emit("read");
    const p = payRequest(body.request ?? {});
    const text = await payMessage(p);
    emit("offchain");
    const pq = await verifySigned(String(body.signer), text, body.signature);
    const tx = await dryRunThenRelay(emit, () => checkPay(p, pq), "pay", [p, pq]);
    return { tx: tx.hash, block: tx.block, amount: p.amount };
  });
}
