import { useEffect, useState } from "react";
import { PERIODS } from "../lib/chain.js";
import { qor, short } from "../lib/format.js";
import { allowanceOf, allowancesFor, allowancesOwnedBy, available, toQor, type Allowance } from "../lib/read.js";
import { Shell } from "../ui/Shell.js";
import { useWallet } from "../ui/useWallet.js";

type Row = { id: bigint; a: Allowance; left: bigint };

async function rows(ids: readonly bigint[]): Promise<Row[]> {
  const out = await Promise.all(ids.map(async (id) => ({ id, a: (await allowanceOf(id))[0], left: (await available(id))[0] })));
  return out.reverse();
}

export default function Mine() {
  const w = useWallet();
  const [given, setGiven] = useState<Row[] | null>(null);
  const [got, setGot] = useState<Row[] | null>(null);

  useEffect(() => {
    if (!w.wallet) return;
    allowancesOwnedBy(w.wallet.evm).then(rows).then(setGiven).catch(() => setGiven([]));
    allowancesFor(w.wallet.evm).then(rows).then(setGot).catch(() => setGot([]));
  }, [w.wallet?.evm]);

  const list = (title: string, items: Row[] | null, other: "owner" | "spender") => (
    <div>
      <h2 style={{ fontSize: 30, marginBottom: 16 }}>{title}</h2>
      {items === null && <p className="muted">Reading the vault…</p>}
      {items?.length === 0 && <p className="muted">None yet.</p>}
      <div className="mine-list">
        {items?.map((r) => (
          <a key={r.id.toString()} className="card mine-item" href={`/a/${r.id}`}>
            <div>
              <div className="eyebrow">No. {r.id.toString().padStart(4, "0")}</div>
              <div className="serif" style={{ fontSize: 22, marginTop: 6 }}>
                {qor(r.a.limit)} QOR a {PERIODS[r.a.period]}
              </div>
              <div className="small muted">
                {other === "spender" ? "to" : "from"} <span className="mono">{short(toQor(other === "spender" ? r.a.spender : r.a.owner), 10, 6)}</span>
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              {r.a.closed ? <span className="chip">Closed</span> : r.a.frozen ? <span className="chip blue">Frozen</span> : <span className="chip green">Active</span>}
              <div className="num small" style={{ marginTop: 8 }}>
                {qor(r.left)} left · {qor(r.a.held)} held
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );

  return (
    <Shell here="mine">
      <section className="wrap" style={{ paddingTop: 48 }}>
        <span className="eyebrow">Mine</span>
        <h1 style={{ margin: "14px 0 30px" }}>Your allowances.</h1>
        {!w.wallet ? (
          <div className="card pad" style={{ maxWidth: 520 }}>
            <p className="muted" style={{ marginTop: 0 }}>
              Connect QoreX to see the allowances you give and the ones you receive.
            </p>
            <button className="btn solid" onClick={w.open} disabled={w.busy}>
              {w.busy ? "Waiting for QoreX…" : "Connect QoreX"}
            </button>
            {w.problem && <div className="notice red" style={{ marginTop: 12 }}>{w.problem.message}</div>}
          </div>
        ) : (
          <div className="split">
            {list("You receive", got, "owner")}
            {list("You give", given, "spender")}
          </div>
        )}
      </section>
    </Shell>
  );
}
