// The owner closes the allowance and gets back everything left in it.
import type { MessageSignature } from "@qorechain/qoresign";
import { verifySigned } from "../server/checks.js";
import { dryRunThenRelay } from "../server/flow.js";
import { closeRequest } from "../server/parse.js";
import { checkClose, closeMessage } from "../server/reads.js";
import { stepStream } from "../server/stream.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { request?: Record<string, unknown>; signer?: string; signature?: MessageSignature };
  return stepStream(async (emit) => {
    emit("read");
    const c = closeRequest(body.request ?? {});
    const text = await closeMessage(c);
    emit("offchain");
    const pq = await verifySigned(String(body.signer), text, body.signature);
    const tx = await dryRunThenRelay(emit, () => checkClose(c, pq), "close", [c, pq]);
    return { tx: tx.hash, block: tx.block };
  });
}
