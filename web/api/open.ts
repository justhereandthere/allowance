// An owner opens an allowance: a signed rule plus a hybrid-signed transfer that funds it.
import type { MessageSignature } from "@qorechain/qoresign";
import { fundMemo } from "../src/lib/chain.js";
import { checkFunding, verifySigned } from "../server/checks.js";
import { dryRunThenRelay } from "../server/flow.js";
import { openRequest } from "../server/parse.js";
import { checkOpen, openMessage } from "../server/reads.js";
import { stepStream } from "../server/stream.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { request?: Record<string, unknown>; signer?: string; signature?: MessageSignature; fundTx?: string };
  return stepStream(async (emit) => {
    emit("read");
    const r = openRequest(body.request ?? {});
    const text = await openMessage(r);
    emit("offchain");
    const pq = await verifySigned(String(body.signer), text, body.signature);
    emit("fund");
    const { credit, txHash } = await checkFunding(body.fundTx, fundMemo(r.nonce), String(body.signer));
    const tx = await dryRunThenRelay(emit, () => checkOpen(r, pq), "open", [r, pq, credit, txHash]);
    return { tx: tx.hash, block: tx.block, id: tx.id, credit };
  });
}
