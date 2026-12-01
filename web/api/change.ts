// The owner changes the rule, freezes or unfreezes: one signed message, checked twice, then relayed.
import type { MessageSignature } from "@qorechain/qoresign";
import { verifySigned } from "../server/checks.js";
import { dryRunThenRelay } from "../server/flow.js";
import { changeRequest } from "../server/parse.js";
import { changeMessage, checkChange } from "../server/reads.js";
import { stepStream } from "../server/stream.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { request?: Record<string, unknown>; signer?: string; signature?: MessageSignature };
  return stepStream(async (emit) => {
    emit("read");
    const c = changeRequest(body.request ?? {});
    const text = await changeMessage(c);
    emit("offchain");
    const pq = await verifySigned(String(body.signer), text, body.signature);
    const tx = await dryRunThenRelay(emit, () => checkChange(c, pq), "change", [c, pq]);
    return { tx: tx.hash, block: tx.block };
  });
}
