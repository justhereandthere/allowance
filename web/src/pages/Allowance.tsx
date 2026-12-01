import { useCallback, useEffect, useMemo, useState } from "react";
import type { Hex } from "viem";
import { PERIODS, REFUSALS, explorerTx, topUpMemo, VAULT_QOR } from "../lib/chain.js";
import { expirySoon, freshNonce, parseQor, qor, short, toUqor } from "../lib/format.js";
import { WalletProblem, sendQor, signText } from "../lib/qorex.js";
import {
  allowanceOf,
  available,
  changeMessage,
  closeMessage,
  isQor,
  jsonSafe,
  payMessage,
  paymentsOf,
  ruleAllows,
  spentThisPeriod,
  toEvm,
  toQor,
  type Allowance as A,
  type Payment,
} from "../lib/read.js";
import { runSteps, type StepState } from "../lib/steps.js";
import { Passbook, when, type PassbookData } from "../ui/Passbook.js";
import { Shell } from "../ui/Shell.js";
import { Steps } from "../ui/Steps.js";
import { useWallet } from "../ui/useWallet.js";

type Loaded = { a: A; recipients: readonly Hex[]; left: bigint; resetsAt: bigint; spent: bigint; payments: readonly Payment[] };

const PAY_STEPS = [
  { id: "offchain", label: "Both halves of your signature", sub: "secp256k1 and ML-DSA-87, against your key on chain" },
  { id: "dryrun", label: "The vault's checks", sub: "pqcVerify, then the rule, as a free dry run" },
  { id: "window", label: "The relayer's window", sub: "scoped to the vault alone" },
  { id: "write", label: "Paying", sub: "pay on AllowanceVault" },
];
const OWNER_STEPS = [
  { id: "offchain", label: "Your signature", sub: "secp256k1 and ML-DSA-87" },
  { id: "dryrun", label: "The vault's checks", sub: "only the owner's key may do this" },
  { id: "window", label: "The relayer's window", sub: "scoped to the vault alone" },
  { id: "write", label: "Writing it", sub: "on AllowanceVault" },
];
const TOPUP_STEPS = [
  { id: "fund", label: "Your transfer", sub: "committed, with a verified ML-DSA-87 layer" },
  { id: "window", label: "The relayer's window", sub: "scoped to the vault alone" },
  { id: "write", label: "Crediting the allowance", sub: "never more than the vault received" },
];

export default function Allowance({ id }: { id: string }) {
  const n = useMemo(() => BigInt(id), [id]);
  const [data, setData] = useState<Loaded | null | undefined>(undefined);
  const [refused, setRefused] = useState<{ when: string; to: string; amount: bigint; why: string }[]>([]);
  const w = useWallet();

  const load = useCallback(async () => {
    const [[a, recipients], [left, resetsAt], spent, payments] = await Promise.all([allowanceOf(n), available(n), spentThisPeriod(n), paymentsOf(n)]);
    if (a.owner === "0x0000000000000000000000000000000000000000") return setData(null);
    setData({ a, recipients, left, resetsAt, spent, payments });
  }, [n]);

  useEffect(() => {
    load().catch(() => setData(null));
  }, [load]);

  const role = w.wallet && data ? (w.wallet.evm.toLowerCase() === data.a.spender.toLowerCase() ? "spender" : w.wallet.evm.toLowerCase() === data.a.owner.toLowerCase() ? "owner" : "visitor") : null;

  const book: PassbookData | null = data
    ? {
        id: id.padStart(4, "0"),
        owner: toQor(data.a.owner),
        spender: toQor(data.a.spender),
        limit: data.a.limit,
        perPayment: data.a.perPayment,
        period: data.a.period,
        recipients: data.recipients.map((r) => toQor(r)),
        left: data.left,
        spent: data.spent,
        held: data.a.held,
        resetsAt: Number(data.resetsAt),
        frozen: data.a.frozen,
        closed: data.a.closed,
        rows: [
          ...refused.map((r) => ({ when: r.when, what: `To ${short(r.to, 10, 6)}`, amount: r.amount, stamp: "refused" as const, note: `${r.why} · refused by the vault, this session` })),
          ...[...data.payments].reverse().map((p) => ({ when: when(Number(p.at)), what: `To ${short(toQor(p.to), 10, 6)}`, amount: p.amount, stamp: "paid" as const })),
        ],
      }
    : null;

  return (
    <Shell>
      <section className="wrap" style={{ paddingTop: 44 }}>
        {data === undefined && <p className="muted">Opening the book…</p>}
        {data === null && (
          <>
            <span className="eyebrow">Allowance</span>
            <h1 style={{ marginTop: 14 }}>No allowance No. {id}.</h1>
          </>
        )}
        {book && data && (
          <div className="book-layout">
            <div>
              <Passbook d={book} />
              <p className="small muted" style={{ marginTop: 14 }}>
                Read from the vault as this page loaded. Total paid so far: <span className="num">{qor(data.a.totalPaid)}</span> QOR in{" "}
                {data.a.payments} payment{data.a.payments === 1 ? "" : "s"}.
              </p>
            </div>
            <aside className="book-side">
              {!w.wallet ? (
                <div className="card pad">
                  <h3>Spend, top up or manage</h3>
                  <p className="muted" style={{ marginTop: 0 }}>
                    Connect QoreX on the testnet. The spender can pay from it, the owner can manage it, and anyone can top it up.
                  </p>
                  <button className="btn solid" onClick={w.open} disabled={w.busy}>
                    {w.busy ? "Waiting for QoreX…" : "Connect QoreX"}
                  </button>
                  {w.problem && <div className="notice red" style={{ marginTop: 14 }}>{w.problem.message}</div>}
                </div>
              ) : (
                <>
                  <div className="who small muted">
                    Connected as <span className="mono">{short(w.wallet.address, 10, 6)}</span>
                    {role === "spender" && <span className="chip green">spender</span>}
                    {role === "owner" && <span className="chip blue">owner</span>}
                  </div>
                  {data.a.closed ? (
                    <div className="notice">This allowance is closed. Everything left in it went back to its owner.</div>
                  ) : (
                    <>
                      {role === "spender" && (
                        <PayForm
                          id={n}
                          data={data}
                          wallet={w.wallet}
                          onDone={load}
                          onRefused={(to, amount, why) => setRefused((x) => [{ when: when(Math.floor(Date.now() / 1000)), to, amount, why }, ...x])}
                        />
                      )}
                      {role === "owner" && <OwnerPanel id={n} data={data} wallet={w.wallet} onDone={load} />}
                      <TopUp id={n} wallet={w.wallet} onDone={load} />
                    </>
                  )}
                </>
              )}
            </aside>
          </div>
        )}
      </section>
    </Shell>
  );
}

/* ------------------------------------------------------------------ spender: pay */

function PayForm({
  id,
  data,
  wallet,
  onDone,
  onRefused,
}: {
  id: bigint;
  data: Loaded;
  wallet: NonNullable<ReturnType<typeof useWallet>["wallet"]>;
  onDone: () => void;
  onRefused: (to: string, amount: bigint, why: string) => void;
}) {
  const [to, setTo] = useState(data.recipients.length ? toQor(data.recipients[0]) : "");
  const [amount, setAmount] = useState("");
  const [verdict, setVerdict] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Record<string, StepState>>({});
  const [result, setResult] = useState<{ ok: true; tx: string; amount: bigint } | { ok: false; error: string; code?: string } | null>(null);
  const wei = parseQor(amount);
  const toOk = isQor(to);

  useEffect(() => {
    setVerdict(null);
    if (!wei || !toOk) return;
    const t = setTimeout(() => ruleAllows(id, toEvm(to), wei).then(setVerdict).catch(() => {}), 250);
    return () => clearTimeout(t);
  }, [to, amount]);

  async function pay() {
    if (!wei || !toOk) return;
    setBusy(true);
    setResult(null);
    setProgress({});
    try {
      const p = { id, to: toEvm(to), amount: wei, nonce: freshNonce(), expiry: expirySoon() };
      const text = await payMessage(p);
      const signature = await signText(wallet.native, wallet.address, text);
      const end = await runSteps("/api/pay", { request: jsonSafe({ ...p, to }), signer: wallet.address, signature }, setProgress);
      if (end.step === "done") {
        setResult({ ok: true, tx: String(end.tx), amount: wei });
        setAmount("");
        onDone();
      } else {
        setResult({ ok: false, error: String(end.error), code: end.code as string | undefined });
        const r = REFUSALS.find((x) => x.code === end.code);
        if (r && end.at === "dryrun") onRefused(to, wei, r.title);
      }
    } catch (e) {
      setResult({ ok: false, error: e instanceof WalletProblem ? e.message : String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  }

  const r = verdict !== null && verdict !== 0 ? REFUSALS[verdict] : null;
  return (
    <div className="card pad form">
      <h3>Pay from this allowance</h3>
      <label className="field">
        <span>To</span>
        {data.recipients.length ? (
          <select className="input mono" value={to} onChange={(e) => setTo(e.target.value)}>
            {data.recipients.map((x) => (
              <option key={x} value={toQor(x)}>
                {toQor(x)}
              </option>
            ))}
          </select>
        ) : (
          <input className="input mono" placeholder="qor1…" value={to} onChange={(e) => setTo(e.target.value.trim())} spellCheck={false} />
        )}
      </label>
      <label className="field">
        <span>Amount</span>
        <div className="with-unit">
          <input className="input mono" inputMode="decimal" placeholder="0.25" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <b>QOR</b>
        </div>
        <small>
          {qor(data.left)} QOR left this {PERIODS[data.a.period]}
          {data.a.perPayment > 0n ? ` · at most ${qor(data.a.perPayment)} a payment` : ""}
        </small>
      </label>
      {r && (
        <div className="notice red">
          <strong>The vault would refuse this: {r.title.toLowerCase()}.</strong> {r.detail}
        </div>
      )}
      <div className="row">
        <button className="btn solid" disabled={busy || !wei || !toOk} onClick={pay}>
          {busy ? "Paying…" : r ? "Try anyway" : "Sign and pay"}
        </button>
        <span className="small muted">One message in QoreX, no gas.</span>
      </div>
      {(busy || Object.keys(progress).length > 0) && <Steps steps={PAY_STEPS} state={progress} />}
      {result?.ok && (
        <div className="notice green paid-note">
          <span className="stamp paid big stamp-in">Paid</span>
          <div>
            <strong>{qor(result.amount)} QOR sent.</strong>{" "}
            <a href={explorerTx(result.tx)} target="_blank" rel="noreferrer">
              See the transaction
            </a>
          </div>
        </div>
      )}
      {result && !result.ok && (
        <div className="notice red paid-note">
          <span className="stamp refused big stamp-in">Refused</span>
          <div>
            {result.error}
            {result.code && <div className="mono small">vault refusal: {result.code}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ owner: change, freeze, close */

function OwnerPanel({ id, data, wallet, onDone }: { id: bigint; data: Loaded; wallet: NonNullable<ReturnType<typeof useWallet>["wallet"]>; onDone: () => void }) {
  const [limit, setLimit] = useState(qor(data.a.limit).replace(/,/g, ""));
  const [cap, setCap] = useState(data.a.perPayment ? qor(data.a.perPayment).replace(/,/g, "") : "");
  const [period, setPeriod] = useState(data.a.period);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, StepState>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(kind: "rule" | "freeze" | "close") {
    setBusy(kind);
    setMsg(null);
    setProgress({});
    try {
      if (kind === "close") {
        const c = { id, nonce: freshNonce(), expiry: expirySoon() };
        const signature = await signText(wallet.native, wallet.address, await closeMessage(c));
        const end = await runSteps("/api/close", { request: jsonSafe(c), signer: wallet.address, signature }, setProgress);
        setMsg(end.step === "done" ? { ok: true, text: "Closed. Everything left in it is on its way back to you." } : { ok: false, text: String(end.error) });
      } else {
        const lw = kind === "freeze" ? data.a.limit : parseQor(limit);
        const cw = kind === "freeze" ? data.a.perPayment : cap.trim() ? parseQor(cap) : 0n;
        if (!lw || cw === null) throw new Error("Write the limit and the payment cap as QOR amounts.");
        const c = {
          id,
          limit: lw,
          perPayment: cw,
          period: kind === "freeze" ? data.a.period : period,
          recipients: [...data.recipients],
          frozen: kind === "freeze" ? !data.a.frozen : data.a.frozen,
          nonce: freshNonce(),
          expiry: expirySoon(),
        };
        const signature = await signText(wallet.native, wallet.address, await changeMessage(c));
        const end = await runSteps(
          "/api/change",
          { request: jsonSafe({ ...c, recipients: c.recipients.map((r) => toQor(r)) }), signer: wallet.address, signature },
          setProgress,
        );
        setMsg(end.step === "done" ? { ok: true, text: kind === "freeze" ? (c.frozen ? "Frozen." : "Unfrozen.") : "The new rule is in force." } : { ok: false, text: String(end.error) });
      }
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof WalletProblem ? e.message : String((e as Error).message ?? e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card pad form">
      <h3>Manage</h3>
      <div className="row">
        <button className="btn" onClick={() => run("freeze")} disabled={!!busy}>
          {busy === "freeze" ? "Signing…" : data.a.frozen ? "Unfreeze" : "Freeze"}
        </button>
        <button className="btn danger" onClick={() => run("close")} disabled={!!busy}>
          {busy === "close" ? "Signing…" : "Close and take it back"}
        </button>
      </div>
      <hr className="rule" />
      <div className="grid2">
        <label className="field">
          <span>Limit</span>
          <div className="with-unit">
            <input className="input mono" value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" />
            <b>QOR</b>
          </div>
        </label>
        <label className="field">
          <span>Per payment (optional)</span>
          <div className="with-unit">
            <input className="input mono" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="no cap" inputMode="decimal" />
            <b>QOR</b>
          </div>
        </label>
      </div>
      <div className="seg" role="group" aria-label="Period">
        {PERIODS.map((p, i) => (
          <button key={p} aria-pressed={period === i} onClick={() => setPeriod(i)}>
            a {p}
          </button>
        ))}
      </div>
      <button className="btn solid" onClick={() => run("rule")} disabled={!!busy}>
        {busy === "rule" ? "Signing…" : "Sign the new rule"}
      </button>
      {(busy || Object.keys(progress).length > 0) && <Steps steps={OWNER_STEPS} state={progress} />}
      {msg && <div className={`notice ${msg.ok ? "green" : "red"}`}>{msg.text}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ anyone: top up */

function TopUp({ id, wallet, onDone }: { id: bigint; wallet: NonNullable<ReturnType<typeof useWallet>["wallet"]>; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Record<string, StepState>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const wei = parseQor(amount);

  async function go() {
    if (!wei) return;
    setBusy(true);
    setMsg(null);
    setProgress({});
    try {
      const res = await sendQor(wallet.address, VAULT_QOR, toUqor(wei), topUpMemo(id));
      const end = await runSteps("/api/topup", { id: id.toString(), fundTx: res.txHash }, setProgress);
      setMsg(end.step === "done" ? { ok: true, text: `${qor(wei)} QOR added.` } : { ok: false, text: String(end.error) });
      if (end.step === "done") setAmount("");
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof WalletProblem ? e.message : String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card pad form">
      <h3>Top up</h3>
      <p className="small muted" style={{ margin: 0 }}>
        A hybrid-signed transfer from QoreX into the vault, credited to this allowance only.
      </p>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <div className="with-unit" style={{ flex: 1 }}>
          <input className="input mono" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5" inputMode="decimal" />
          <b>QOR</b>
        </div>
        <button className="btn" onClick={go} disabled={busy || !wei}>
          {busy ? "Sending…" : "Add"}
        </button>
      </div>
      {(busy || Object.keys(progress).length > 0) && <Steps steps={TOPUP_STEPS} state={progress} />}
      {msg && <div className={`notice ${msg.ok ? "green" : "red"}`}>{msg.text}</div>}
    </div>
  );
}
