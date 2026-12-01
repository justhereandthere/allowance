import { PERIODS } from "../lib/chain.js";
import { date, qor, short, until } from "../lib/format.js";

export type LedgerRow = { when: string; what: string; amount?: bigint; stamp?: "paid" | "refused"; note?: string };

export type PassbookData = {
  id: string;
  owner: string;
  spender: string;
  limit: bigint;
  perPayment: bigint;
  period: number;
  recipients: string[];
  left: bigint;
  spent: bigint;
  held: bigint;
  resetsAt: number;
  frozen: boolean;
  closed: boolean;
  rows: LedgerRow[];
};

export function ruleLine(d: Pick<PassbookData, "limit" | "perPayment" | "period" | "recipients">) {
  const parts = [`${qor(d.limit)} QOR a ${PERIODS[d.period]}`];
  if (d.perPayment > 0n) parts.push(`at most ${qor(d.perPayment)} QOR a payment`);
  parts.push(d.recipients.length ? `only to ${d.recipients.map((r) => short(r, 8, 4)).join(", ")}` : "to anyone");
  return parts.join(" · ");
}

/** An allowance, printed like a savings passbook. */
export function Passbook({ d, sample = false }: { d: PassbookData; sample?: boolean }) {
  const pct = d.limit > 0n ? Number((d.spent * 1000n) / d.limit) / 10 : 0;
  const status = d.closed ? <span className="chip">Closed</span> : d.frozen ? <span className="chip blue">Frozen</span> : <span className="chip green">Active</span>;
  return (
    <article className="passbook" aria-label={`Allowance ${d.id}`}>
      <header className="pb-head">
        <div>
          <div className="eyebrow">Allowance · No. {d.id}</div>
          <div className="pb-title" style={{ marginTop: 8 }}>
            {qor(d.limit)} QOR a {PERIODS[d.period]}
          </div>
          <div className="pb-sub">
            from <span className="mono">{short(d.owner, 10, 6)}</span> to <span className="mono">{short(d.spender, 10, 6)}</span>
          </div>
        </div>
        {status}
      </header>
      <dl className="pb-figures" style={{ margin: 0 }}>
        <div>
          <dt>Left this {PERIODS[d.period]}</dt>
          <dd>
            {qor(d.left)} <small>QOR</small>
          </dd>
        </div>
        <div>
          <dt>Held</dt>
          <dd>
            {qor(d.held)} <small>QOR</small>
          </dd>
        </div>
        <div>
          <dt>Rule</dt>
          <dd style={{ font: "500 13.5px/1.45 var(--sans)", letterSpacing: 0 }}>{ruleLine(d).replace(/^[^·]+· ?/, "") || "to anyone"}</dd>
        </div>
      </dl>
      <div className="meter">
        <div className={`meter-bar${pct >= 100 ? " full" : ""}`} role="img" aria-label={`${qor(d.spent)} of ${qor(d.limit)} QOR spent this ${PERIODS[d.period]}`}>
          <i style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
        <div className="meter-legend">
          <span className="num">
            {qor(d.spent)} of {qor(d.limit)} spent
          </span>
          <span>{d.closed ? "closed" : d.frozen ? "frozen" : sample ? "resets on Monday" : `resets ${until(d.resetsAt)}`}</span>
        </div>
      </div>
      <table className="ledger">
        <thead>
          <tr>
            <th className="hide-sm">Date</th>
            <th>Entry</th>
            <th className="amt">QOR</th>
          </tr>
        </thead>
        <tbody>
          {d.rows.length === 0 && (
            <tr className="empty">
              <td colSpan={3}>Nothing spent yet.</td>
            </tr>
          )}
          {d.rows.map((r, i) => (
            <tr key={i}>
              <td className="hide-sm muted num" style={{ fontSize: 12.5 }}>
                {r.when}
              </td>
              <td>
                <div className="row" style={{ gap: 10 }}>
                  <span>{r.what}</span>
                  {r.stamp && <span className={`stamp ${r.stamp}`}>{r.stamp}</span>}
                </div>
                {r.note && <div className="small muted">{r.note}</div>}
              </td>
              <td className="amt" style={{ color: r.stamp === "refused" ? "var(--faint)" : undefined, textDecoration: r.stamp === "refused" ? "line-through" : undefined }}>
                {r.amount !== undefined ? `−${qor(r.amount)}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

export const when = (unix: number) => date(unix);
