import { useEffect, useState } from "react";
import { DEMO_VIDEO, QOR } from "../lib/chain.js";
import { qor } from "../lib/format.js";
import { count, totalHeld } from "../lib/read.js";
import { Passbook, type PassbookData } from "../ui/Passbook.js";
import { Shell } from "../ui/Shell.js";

const SAMPLE: PassbookData = {
  id: "0007",
  owner: "0x68e5bc90e79fdb8a084b20161047939e1104950d",
  spender: "0x5b1e0ad4c2c97f1b7e0c3f6aa94d8db1e2f40c7a",
  limit: 10n * QOR,
  perPayment: 4n * QOR,
  period: 1,
  recipients: [],
  left: 3n * QOR + QOR / 2n,
  spent: 6n * QOR + QOR / 2n,
  held: 23n * QOR + QOR / 2n,
  resetsAt: 0,
  frozen: false,
  closed: false,
  rows: [
    { when: "Mon 09:14", what: "Lunch, campus café", amount: 2n * QOR + QOR / 2n, stamp: "paid" },
    { when: "Tue 16:02", what: "Data bundle", amount: 4n * QOR, stamp: "paid" },
    { when: "Thu 21:40", what: "New trainers", amount: 6n * QOR, stamp: "refused", note: "Over the 4 QOR payment cap" },
    { when: "Fri 03:12", what: "Unknown device", amount: 3n * QOR, stamp: "refused", note: "Signed with a stolen classical key" },
  ],
};

export function Landing({ notFound = false }: { notFound?: boolean }) {
  const [stats, setStats] = useState<{ n: bigint; held: bigint } | null>(null);
  useEffect(() => {
    Promise.all([count(), totalHeld()])
      .then(([n, held]) => setStats({ n, held }))
      .catch(() => {});
  }, []);

  return (
    <Shell>
      {notFound && (
        <div className="wrap" style={{ paddingTop: 24 }}>
          <div className="notice">That page isn't in the book. Here's the front page instead.</div>
        </div>
      )}

      <section className="wrap hero">
        <div className="hero-copy">
          <span className="eyebrow">Pocket money on QoreChain</span>
          <h1>
            An allowance the chain keeps <em>honest.</em>
          </h1>
          <p className="lede">
            Give someone QOR to spend with a rule you set: so much a week, at most so much at once, only to people you name. They spend it
            themselves. Anything your rule doesn't allow, the chain refuses, and every payment is signed with a post-quantum key.
          </p>
          <div className="row" style={{ marginTop: 8 }}>
            <a className="btn solid" href="/give">
              Give an allowance
            </a>
            <a className="btn" href="/try">
              Try one now
            </a>
            <a className="btn quiet" href={DEMO_VIDEO} target="_blank" rel="noreferrer">
              Watch the 2-minute demo
            </a>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Testnet QOR, takes about a minute.{" "}
            {stats && (
              <>
                <span className="num">{stats.n.toString()}</span> allowance{stats.n === 1n ? "" : "s"} opened so far, <span className="num">{qor(stats.held)}</span> QOR
                held by the vault right now.
              </>
            )}
          </p>
        </div>
        <div className="hero-book">
          <Passbook d={SAMPLE} sample />
        </div>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <span className="eyebrow">Who it's for</span>
          <h2>Money you hand over, with the rules attached.</h2>
        </div>
        <div className="uses">
          {[
            ["Pocket money", "10 QOR a week for a younger sibling. They spend it where they like, and never more than you gave."],
            ["A team budget", "A weekly budget for a moderator or a contractor, payable only to the vendors you name."],
            ["Someone's errands", "Cover a helper's costs with a cap on every payment, so one mistake stays small."],
            ["Your own spending", "Put your weekly crypto budget in an allowance to yourself, and freeze it on a bad day."],
          ].map(([t, d]) => (
            <article key={t} className="card pad use">
              <h3>{t}</h3>
              <p className="muted" style={{ margin: 0 }}>
                {d}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="wrap section">
        <div className="section-head">
          <span className="eyebrow">How it works</span>
          <h2>Three steps. The last one isn't up to anyone.</h2>
        </div>
        <ol className="how">
          <li>
            <span className="how-n">I.</span>
            <h3>You give</h3>
            <p className="muted">
              Write the rule and sign it in QoreX. Then fund it: one transfer into the vault, signed with your classical key and your ML-DSA-87
              post-quantum key together.
            </p>
          </li>
          <li>
            <span className="how-n">II.</span>
            <h3>They spend</h3>
            <p className="muted">
              Each payment is one message the spender signs in QoreX, naming who gets paid and how much. No gas, no wallet juggling.
            </p>
          </li>
          <li>
            <span className="how-n">III.</span>
            <h3>The chain decides</h3>
            <p className="muted">
              The vault rebuilds the exact text, checks the signature with <code>pqcVerify</code> against the key on chain, then checks your rule.
              Allowed, the money moves. Not allowed, it says why.
            </p>
          </li>
        </ol>
      </section>

      <section className="wrap section">
        <div className="split">
          <div>
            <span className="eyebrow">What it refuses</span>
            <h2 style={{ margin: "16px 0 22px" }}>No means no, on chain.</h2>
            <ul className="refusals">
              {[
                ["More than this week's limit", "OverLimit"],
                ["Too much in one payment", "OverPaymentCap"],
                ["Someone who isn't on your list", "RecipientNotAllowed"],
                ["Anything while it's frozen", "Frozen"],
                ["A payment signed by a stolen classical key", "BadSignature"],
                ["The same signed payment twice", "NonceUsed"],
              ].map(([t, c]) => (
                <li key={c}>
                  <span>{t}</span>
                  <span className="stamp refused">{c}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <span className="eyebrow">You stay in charge</span>
            <h2 style={{ margin: "16px 0 22px" }}>Only your key can change it.</h2>
            <p className="lede">
              Top it up, change the rule, freeze it or close it and take back what's left. Each of those is signed with your ML-DSA-87 key, so not
              the spender, not us, and not someone holding your stolen classical key can do it for you.
            </p>
            <div className="notice" style={{ marginTop: 22 }}>
              <strong>Why post-quantum?</strong> A quantum computer will one day work out a classical private key from its public key. On
              QoreChain your account also holds an ML-DSA-87 key that such a computer can't break, and the vault only listens to that one.
            </div>
          </div>
        </div>
      </section>
    </Shell>
  );
}
