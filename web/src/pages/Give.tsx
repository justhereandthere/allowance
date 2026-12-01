import { useEffect, useMemo, useState } from "react";
import { PERIODS, QOR, VAULT_QOR, fundMemo } from "../lib/chain.js";
import { expirySoon, freshNonce, parseQor, qor, short, toUqor } from "../lib/format.js";
import { WalletProblem, sendQor, signText, type MessageSignature } from "../lib/qorex.js";
import { isQor, jsonSafe, openMessage, toEvm } from "../lib/read.js";
import { runSteps, type StepState } from "../lib/steps.js";
import { Passbook } from "../ui/Passbook.js";
import { Shell } from "../ui/Shell.js";
import { Steps } from "../ui/Steps.js";
import { useWallet } from "../ui/useWallet.js";

const STEPS = [
  { id: "offchain", label: "Your signature", sub: "secp256k1 and ML-DSA-87, against your key on chain" },
  { id: "fund", label: "Your transfer", sub: "committed, with a verified ML-DSA-87 layer and this request's memo" },
  { id: "dryrun", label: "The vault's checks", sub: "pqcVerify, the rule, and that the money really arrived" },
  { id: "window", label: "The relayer's window", sub: "scoped to the vault alone" },
  { id: "write", label: "Opening the allowance", sub: "open on AllowanceVault" },
];

export default function Give() {
  const w = useWallet();
  const [spender, setSpender] = useState("");
  const [fund, setFund] = useState("10");
  const [limit, setLimit] = useState("5");
  const [cap, setCap] = useState("");
  const [period, setPeriod] = useState(1);
  const [onlyTo, setOnlyTo] = useState<string[]>([]);
  const [nonce] = useState(freshNonce);
  const [expiry] = useState(expirySoon);
  const [text, setText] = useState<string | null>(null);
  const [sig, setSig] = useState<MessageSignature | null>(null);
  const [fundTx, setFundTx] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, StepState>>({});
  const [err, setErr] = useState<string | null>(null);

  const fundWei = parseQor(fund);
  const limitWei = parseQor(limit);
  const capWei = cap.trim() ? parseQor(cap) : 0n;
  const recips = onlyTo.map((s) => s.trim()).filter(Boolean);
  const valid =
    !!w.wallet && isQor(spender) && !!fundWei && !!limitWei && capWei !== null && capWei <= limitWei && recips.every(isQor) && recips.length <= 3;
  const request = useMemo(
    () =>
      valid && w.wallet
        ? { owner: w.wallet.evm, spender: toEvm(spender), limit: limitWei!, perPayment: capWei!, period, recipients: recips.map(toEvm), nonce, expiry }
        : null,
    [valid, spender, limit, cap, period, onlyTo.join(), w.wallet?.evm],
  );

  // Any change to the rule invalidates what was signed.
  useEffect(() => {
    setSig(null);
    setText(null);
    if (!request) return;
    const t = setTimeout(() => openMessage(request).then(setText).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [request]);

  const step = !w.wallet ? 0 : !sig ? 1 : !fundTx ? 2 : 3;

  async function signIt() {
    if (!w.wallet || !text) return;
    setErr(null);
    setBusy("sign");
    try {
      setSig(await signText(w.wallet.native, w.wallet.address, text));
    } catch (e) {
      setErr(e instanceof WalletProblem ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  async function fundIt() {
    if (!w.wallet || !fundWei) return;
    setErr(null);
    setBusy("fund");
    try {
      const res = await sendQor(w.wallet.address, VAULT_QOR, toUqor(fundWei), fundMemo(nonce));
      setFundTx(res.txHash);
    } catch (e) {
      setErr(e instanceof WalletProblem ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  async function openIt() {
    if (!w.wallet || !request || !sig || !fundTx) return;
    setErr(null);
    setBusy("open");
    setProgress({});
    const end = await runSteps(
      "/api/open",
      { request: jsonSafe({ ...request, owner: w.wallet.address, spender, recipients: recips }), signer: w.wallet.address, signature: sig, fundTx },
      setProgress,
    );
    setBusy(null);
    if (end.step === "done") location.href = `/a/${end.id}`;
    else setErr(String(end.error));
  }

  return (
    <Shell here="give">
      <section className="wrap" style={{ paddingTop: 48 }}>
        <span className="eyebrow">Give an allowance</span>
        <h1 style={{ margin: "14px 0 30px" }}>Write the rule. Sign it. Fund it.</h1>
        <div className="give">
          <div className="give-form">
            {!w.wallet && (
              <div className="card pad">
                <h3>Connect QoreX</h3>
                <p className="muted" style={{ marginTop: 0 }}>
                  The account you connect becomes the allowance's owner. Its ML-DSA-87 key alone can change, freeze or close it.
                </p>
                <button className="btn solid" onClick={w.open} disabled={w.busy}>
                  {w.busy ? "Waiting for QoreX…" : "Connect QoreX"}
                </button>
                {w.problem && <div className="notice red" style={{ marginTop: 12 }}>{w.problem.message}</div>}
              </div>
            )}
            {w.wallet && (
              <div className="card pad form">
                <div className="small muted">
                  Owner <span className="mono">{short(w.wallet.address, 10, 6)}</span>
                  {w.wallet.balance !== null && <> · {qor(w.wallet.balance)} QOR</>}
                </div>
                <label className="field">
                  <span>Who gets it</span>
                  <input className="input mono" placeholder="qor1… the spender's account" value={spender} onChange={(e) => setSpender(e.target.value.trim())} spellCheck={false} />
                  {spender && !isQor(spender) && <small style={{ color: "var(--red)" }}>That isn't a qor1 address.</small>}
                </label>
                <div className="grid2">
                  <label className="field">
                    <span>Put in now</span>
                    <div className="with-unit">
                      <input className="input mono" value={fund} onChange={(e) => setFund(e.target.value)} inputMode="decimal" />
                      <b>QOR</b>
                    </div>
                  </label>
                  <label className="field">
                    <span>They may spend</span>
                    <div className="with-unit">
                      <input className="input mono" value={limit} onChange={(e) => setLimit(e.target.value)} inputMode="decimal" />
                      <b>QOR</b>
                    </div>
                  </label>
                </div>
                <div className="field">
                  <span>Every</span>
                  <div className="seg" role="group" aria-label="Period">
                    {PERIODS.map((p, i) => (
                      <button key={p} aria-pressed={period === i} onClick={() => setPeriod(i)}>
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="field">
                  <span>At most per payment (optional)</span>
                  <div className="with-unit">
                    <input className="input mono" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="no cap" inputMode="decimal" />
                    <b>QOR</b>
                  </div>
                  {capWei !== null && !!limitWei && capWei > limitWei && <small style={{ color: "var(--red)" }}>The cap can't be above the limit.</small>}
                </label>
                <div className="field">
                  <span>Only to (optional, up to three)</span>
                  {onlyTo.map((v, i) => (
                    <div className="row" key={i} style={{ flexWrap: "nowrap" }}>
                      <input
                        className="input mono"
                        placeholder="qor1…"
                        value={v}
                        onChange={(e) => setOnlyTo(onlyTo.map((x, j) => (j === i ? e.target.value : x)))}
                        spellCheck={false}
                      />
                      <button className="btn quiet sm" onClick={() => setOnlyTo(onlyTo.filter((_, j) => j !== i))} aria-label="Remove">
                        Remove
                      </button>
                    </div>
                  ))}
                  {onlyTo.length < 3 && (
                    <button className="btn quiet sm" style={{ justifySelf: "start" }} onClick={() => setOnlyTo([...onlyTo, ""])}>
                      + Name someone
                    </button>
                  )}
                  {onlyTo.length === 0 && <small>Leave empty to let them pay anyone.</small>}
                </div>

                {text && (
                  <>
                    <hr className="rule" />
                    <div className="field">
                      <span>What you sign</span>
                      <pre className="letter">{text}</pre>
                    </div>
                  </>
                )}

                <ol className="give-steps">
                  <li data-done={!!sig} data-active={step === 1}>
                    <button className="btn solid" onClick={signIt} disabled={!text || !!sig || !!busy}>
                      {sig ? "Signed" : busy === "sign" ? "Waiting for QoreX…" : "1. Sign the rule"}
                    </button>
                  </li>
                  <li data-done={!!fundTx} data-active={step === 2}>
                    <button className="btn solid" onClick={fundIt} disabled={!sig || !!fundTx || !!busy}>
                      {fundTx ? `Sent ${fund} QOR` : busy === "fund" ? "Waiting for QoreX…" : `2. Send ${fund || "…"} QOR`}
                    </button>
                  </li>
                  <li data-active={step === 3}>
                    <button className="btn solid" onClick={openIt} disabled={!fundTx || busy === "open"}>
                      {busy === "open" ? "Opening…" : "3. Open the allowance"}
                    </button>
                  </li>
                </ol>
                {(busy === "open" || Object.keys(progress).length > 0) && <Steps steps={STEPS} state={progress} />}
                {err && <div className="notice red">{err}</div>}
              </div>
            )}
          </div>
          <aside className="give-preview">
            <div className="eyebrow" style={{ marginBottom: 12 }}>
              Preview
            </div>
            <Passbook
              sample
              d={{
                id: "new",
                owner: w.wallet?.address ?? "qor1… you",
                spender: isQor(spender) ? spender : "qor1… them",
                limit: limitWei ?? 0n,
                perPayment: capWei ?? 0n,
                period,
                recipients: recips.filter(isQor),
                left: limitWei && fundWei ? (limitWei < fundWei ? limitWei : fundWei) : 0n,
                spent: 0n,
                held: fundWei ?? 0n,
                resetsAt: 0,
                frozen: false,
                closed: false,
                rows: [],
              }}
            />
            <p className="small muted" style={{ marginTop: 14 }}>
              The money sits in the vault, not with us. You can top it up, change the rule, freeze it or close it and take back what's left, at any
              time.
              {!!fundWei && !!limitWei && (
                <> At this rule, {qor(fundWei)} QOR lasts about {Math.max(1, Number(fundWei / (limitWei > 0n ? limitWei : QOR)))} {PERIODS[period]}{Number(fundWei / limitWei) === 1 ? "" : "s"}.</>
              )}
            </p>
          </aside>
        </div>
      </section>
    </Shell>
  );
}
