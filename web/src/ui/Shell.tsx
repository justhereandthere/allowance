import type { ReactNode } from "react";
import { DEMO_VIDEO, RELAYER_QOR, VAULT, VAULT_QOR, explorerAddress } from "../lib/chain.js";
import { Mark } from "./Mark.js";

export const REPO = "https://github.com/justhereandthere/allowance";

export function Shell({ children, here }: { children: ReactNode; here?: string }) {
  const cur = (p: string) => (here === p ? { "aria-current": "page" as const } : {});
  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="/">
            <Mark />
            Allowance
          </a>
          <nav className="nav" aria-label="Main">
            <a href="/give" {...cur("give")}>Give an allowance</a>
            <a href="/try" {...cur("try")}>Try it</a>
            <a href="/mine" {...cur("mine")} className="hide-sm">Mine</a>
            <a href={REPO} className="hide-sm">Code</a>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="foot">
        <div className="wrap">
          <div>
            <a className="brand" href="/" style={{ fontSize: 20 }}>
              <Mark size={22} />
              Allowance
            </a>
            <p style={{ maxWidth: 380, margin: "12px 0 0" }}>
              Pocket money the chain keeps honest. Every spend is signed with a post-quantum ML-DSA-87 key and checked on QoreChain. Built on the
              diana testnet for Build Before Q-Day. MIT licence.
            </p>
          </div>
          <div>
            <h4>On chain</h4>
            <ul>
              <li>
                Vault{" "}
                <a className="mono" href={explorerAddress(VAULT_QOR)} target="_blank" rel="noreferrer">
                  {VAULT}
                </a>
              </li>
              <li>
                Relayer{" "}
                <a className="mono" href={explorerAddress(RELAYER_QOR)} target="_blank" rel="noreferrer">
                  {RELAYER_QOR}
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4>More</h4>
            <ul>
              <li><a href={DEMO_VIDEO}>Demo video</a></li>
              <li><a href={REPO}>Source code</a></li>
              <li><a href={`${REPO}/blob/main/docs/THREAT_MODEL.md`}>Threat model</a></li>
              <li><a href="https://build.qorechain.io/p/allowance">Build Before Q-Day</a></li>
            </ul>
          </div>
        </div>
      </footer>
    </>
  );
}
