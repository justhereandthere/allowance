// Anyone tops up an allowance with a hybrid-signed QoreX transfer whose memo names it.
import { topUpMemo } from "../src/lib/chain.js";
import { checkFunding } from "../server/checks.js";
import { Refusal } from "../server/http.js";
import { RelayRefused, ensureWindow, relay } from "../server/relayer.js";
import { allowanceOf } from "../server/reads.js";
import { stepStream } from "../server/stream.js";
import { REFUSALS } from "../src/lib/chain.js";

export const config = { maxDuration: 60 };

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { id?: string; fundTx?: string };
  return stepStream(async (emit) => {
    emit("read");
    if (!body.id || !/^\d{1,12}$/.test(body.id)) throw new Refusal("Which allowance?");
    const id = BigInt(body.id);
    const [a] = await allowanceOf(id);
    if (a.owner === "0x0000000000000000000000000000000000000000" || a.closed) throw new Refusal(REFUSALS[4].detail, 404, "NoAllowance");
    emit("fund");
    const { credit, txHash } = await checkFunding(body.fundTx, topUpMemo(id));
    emit("window");
    await ensureWindow();
    emit("write");
    try {
      const tx = await relay("topUp", [id, credit, txHash]);
      return { tx: tx.hash, block: tx.block, credit };
    } catch (e) {
      if (e instanceof RelayRefused) throw new Refusal(REFUSALS[e.refusal].title, 422, REFUSALS[e.refusal].code);
      throw e;
    }
  });
}
