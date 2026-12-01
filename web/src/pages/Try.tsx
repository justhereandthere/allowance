import { useState } from "react";
import { runSteps, type StepState } from "../lib/steps.js";
import { sendQor } from "../lib/qorex.js";
import { qor, short } from "../lib/format.js";
import { Shell } from "../ui/Shell.js";
import { Steps } from "../ui/Steps.js";
import { useWallet } from "../ui/useWallet.js";

const STEPS = [
  { id: "sign", label: "The demo owner signs your allowance", sub: "with its own ML-DSA-87 key, as you would in QoreX" },
  { id: "fund", label: "It funds it", sub: "1.5 QOR into the vault, a hybrid-signed transfer" },
  { id: "dryrun", label: "The vault's checks", sub: "pqcVerify on the owner's signature, then the rule" },
  { id: "window", label: "The relayer's window", sub: "scoped to the vault alone" },
  { id: "write", label: "Opening your allowance", sub: "open on AllowanceVault" },
];

export default function Try() {
  const w = useWallet();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Record<string, StepState>>({});
  const [err, setErr] = useState<string | null>(null);

  async function get() {
    if (!w.wallet) return;
    setBusy(true);
    setErr(null);
    setProgress({});
    const end = await runSteps("/api/demo", { spender: w.wallet.address }, setProgress);
    setBusy(false);
    if (end.step === "done") location.href = `/a/${end.id}?demo=1`;
    else setErr(String(end.error));
  }

  async function registerKey() {
    if (!w.wallet) return;
    setBusy(true);
    try {
      await sendQor(w.wallet.address, w.wallet.address, 1n, "Allowance: register my post-quantum key");
      await new Promise((r) => setTimeout(r, 4000));
      await w.refresh(w.wallet.address, w.wallet.native);
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy(false);
    }
  }

  const keyOk = !!w.wallet?.key?.registered && !!w.wallet.key.proven;
  return (
    <Shell here="try">
      <section className="wrap narrow" style={{ paddingTop: 54 }}>
        <span className="eyebrow">Try it</span>
        <h1 style={{ margin: "14px 0 18px" }}>
          Get an allowance <em>now.</em>
        </h1>
        <p className="lede">
          Our demo owner gives you 1.5 test QOR with a rule: <strong>1 QOR a week, at most 0.5 QOR a payment, to anyone.</strong> Spend some, then
          try to spend more than the rule allows and watch the vault say no.
        </p>
        <ol className="try-list">
          <li data-done={!!w.wallet}>
            <div>
              <h3>Connect QoreX on the testnet</h3>
              {w.wallet ? (
                <p className="mono small muted">{short(w.wallet.address, 12, 8)} · {w.wallet.balance !== null ? `${qor(w.wallet.balance)} QOR` : ""}</p>
              ) : (
                <>
                  <p className="small muted">
                    Switch QoreX to the testnet first: click its version number seven times, then <em>Switch to testnet</em>.
                  </p>
                  <button className="btn solid" onClick={w.open} disabled={w.busy}>
                    {w.busy ? "Waiting for QoreX…" : "Connect QoreX"}
                  </button>
                </>
              )}
              {w.problem && <div className="notice red">{w.problem.message}</div>}
            </div>
          </li>
          <li data-done={keyOk} data-active={!!w.wallet}>
            <div>
              <h3>Your post-quantum key</h3>
              {w.wallet &&
                (keyOk ? (
                  <p className="small muted">Registered and proven on chain. You can spend.</p>
                ) : (
                  <>
                    <p className="small muted">
                      Your account has no ML-DSA-87 key on chain yet. QoreX registers it with your first transaction: send yourself 0.000001 QOR.
                    </p>
                    <button className="btn" onClick={registerKey} disabled={busy}>
                      Register my key
                    </button>
                  </>
                ))}
            </div>
          </li>
          <li data-active={keyOk}>
            <div>
              <h3>Receive your allowance</h3>
              {keyOk && (
                <>
                  <button className="btn solid" onClick={get} disabled={busy}>
                    {busy ? "Opening…" : "Give me a demo allowance"}
                  </button>
                  {(busy || Object.keys(progress).length > 0) && (
                    <div style={{ marginTop: 16 }}>
                      <Steps steps={STEPS} state={progress} />
                    </div>
                  )}
                </>
              )}
              {err && <div className="notice red">{err}</div>}
            </div>
          </li>
        </ol>
      </section>
    </Shell>
  );
}
