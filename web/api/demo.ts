// Try it now: the demo owner gives the visitor a small allowance, funded and signed for real.
// 1.5 QOR in it, 1 QOR a week, at most 0.5 QOR a payment, to anyone: enough to see a payment go
// through and to see the vault refuse one over the limit.
import { fetchPqcStatus } from "@qorechain/sdk";
import { DEMO_EVM, QOR, REFUSALS, REST, fundMemo } from "../src/lib/chain.js";
import { checkFunding, evmOf } from "../server/checks.js";
import { demoFund, demoOwner, demoSign } from "../server/demo.js";
import { dryRunThenRelay } from "../server/flow.js";
import { Refusal } from "../server/http.js";
import { allowanceOf, allowancesFor, checkOpen, openMessage, type OpenRequest } from "../server/reads.js";
import { stepStream } from "../server/stream.js";
import { randomBytes } from "node:crypto";

export const config = { maxDuration: 60 };

const FUND_UQOR = 1_500_000n; // 1.5 QOR
const LIMIT = 1n * QOR;
const PER_PAYMENT = QOR / 2n;

export async function POST(req: Request): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { spender?: string };
  return stepStream(async (emit) => {
    emit("read");
    const spender = evmOf(String(body.spender));
    // One demo allowance per account: hand back the one already given.
    for (const id of [...(await allowancesFor(spender))].reverse()) {
      const [a] = await allowanceOf(id);
      if (a.owner.toLowerCase() === DEMO_EVM.toLowerCase() && !a.closed) return { id, existing: true };
    }
    const key = await fetchPqcStatus({ rest: REST, address: String(body.spender) }).catch(() => null);
    if (!key?.registered) throw new Refusal(`${REFUSALS[5].title}. Send any transaction from QoreX once (it registers your key), then try again.`, 422, "NoKey");

    const owner = await demoOwner();
    const r: OpenRequest = {
      owner: owner.evm as `0x${string}`,
      spender,
      limit: LIMIT,
      perPayment: PER_PAYMENT,
      period: 1,
      recipients: [],
      nonce: `0x${randomBytes(32).toString("hex")}`,
      expiry: BigInt(Math.floor(Date.now() / 1000) + 900),
    };
    emit("sign");
    const sig = await demoSign(await openMessage(r));
    emit("fund");
    const fundTx = await demoFund(FUND_UQOR, fundMemo(r.nonce));
    const { credit, txHash } = await checkFunding(fundTx, fundMemo(r.nonce), owner.cosmos);
    const tx = await dryRunThenRelay(emit, () => checkOpen(r, sig), "open", [r, sig, credit, txHash]);
    return { id: tx.id, tx: tx.hash, fundTx, existing: false };
  });
}
