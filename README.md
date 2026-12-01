# Allowance

[![Built on QoreChain](https://build.qorechain.io/badge/allowance.svg)](https://build.qorechain.io/p/allowance) [![ci](https://github.com/justhereandthere/allowance/actions/workflows/ci.yml/badge.svg)](https://github.com/justhereandthere/allowance/actions/workflows/ci.yml)

**Pocket money the chain keeps honest.**

Give someone QOR to spend with a rule you set: so much a day, week or month, at most so much in one
payment, and optionally only to people you name. They spend it themselves, one signed message per payment.
`AllowanceVault` on QoreChain refuses anything the rule doesn't allow, and every spend and every change is
an **ML-DSA-87** signature the vault checks itself with `pqcVerify`. A stolen classical key spends nothing.

- **Live:** https://allowance-qore.vercel.app
- **Try it in a minute:** https://allowance-qore.vercel.app/try gives you a small demo allowance to spend
- **Guide for judges:** [docs/TRY_IT.md](docs/TRY_IT.md)
- **Demo video (2:06):** [on X](https://x.com/mcgrodeth/status/2127750366179561588) · [download](docs/allowance-demo.mp4)
- Built for [Build Before Q-Day](https://build.qorechain.io), Quantum Pass track: [project page](https://build.qorechain.io/p/allowance). MIT licence.

![Allowance](docs/cover.png)

## What it's for

- **Pocket money:** 10 QOR a week for a younger sibling, spent where they like, never more than you gave.
- **A team budget:** a weekly budget for a moderator or contractor, payable only to vendors you name.
- **Someone's errands:** cover a helper's costs with a cap on every payment.
- **Your own spending:** put your weekly budget in an allowance to yourself, and freeze it on a bad day.

## How it works

```
 Owner (QoreX)                         Allowance server                     AllowanceVault (diana)
 ─────────────                         ────────────────                     ──────────────────────
 signs the rule  ──────────────────►  QoreSign: both halves ok?
 sends QOR to the vault (hybrid) ──►  inspectTransaction: committed,
                                       ML-DSA-87 layer verified,
                                       memo names this request
                                       checkOpen (free dry run) ────────►  pqcKeyStatus + pqcVerify
                                       relayer: open(…, credit, tx) ────►  credit ≤ QOR received and
                                                                            not yet allocated; tx once
 Spender (QoreX)
 signs "Pay 0.3 QOR to …" ─────────►  QoreSign, then checkPay ─────────►  pqcVerify, then the rule
                                       relayer: pay(…) ─────────────────►  limit, cap, recipients,
                                                                            frozen, balance → transfer
```

Every text a person signs is built by the vault itself (`openMessage`, `payMessage`, `changeMessage`,
`closeMessage`), so the page and the chain can never disagree on a byte. QoreX signs
`"qorechain-msg-v1|qorechain-diana|" + text` (QoreSign message-signing v1). A payment reads:

```
Allowance #1: payment

Pay 0.3 QOR to 0xc3ea187e5cfd14dc7b8f901478c284baba4fe3e1 from the allowance 0x98a4f6b59983bf70c670ccfd2a0b9f7c26017aed gives me.

From: 0x68e5bc90e79fdb8a084b20161047939e1104950d
Payment: 0x…
Valid until: …
Vault: 0x724a3d08647c2f623c4ed1187c5773ca2e5b2cdf
```

### What the vault refuses

| Attempt | Refusal |
|---|---|
| More than is left of this period's limit | `OverLimit` |
| More than the per-payment cap | `OverPaymentCap` |
| Paying someone not on the owner's list | `RecipientNotAllowed` |
| Anything while frozen | `Frozen` |
| A payment signed by a stolen classical key (Q-Day) | `BadSignature` |
| A signed payment redirected or re-priced | `BadSignature` |
| The same signed payment twice | `NonceUsed` |
| The spender raising their own limit, or closing it to pocket the rest | `BadSignature` |
| Crediting QOR the vault never received, or one transfer twice | `NotFunded`, `FundAlreadyUsed` |

The page warns before anyone signs (`ruleAllows`, a free call); if someone signs anyway, the vault refuses
with the same check (`checkPay`, run against the deployed vault) before anything is submitted, so nothing is
written, and the ledger stamps the attempt **REFUSED** for that session.

## Quantum Pass requirements → evidence

| Requirement | Where |
|---|---|
| Built with `create-qorechain-dapp` | First commit [`3df1f03`](../../commit/3df1f03) is the untouched output of `npx create-qorechain-dapp@0.14.0 web --template viem-wagmi` and `… contracts --template foundry`; the template's `scripts/window.ts` registered the relayer's and demo owner's ML-DSA-87 keys and opened the deploy window |
| Connects QoreX | `web/src/lib/qorex.ts`: `enable`, `getKey`, `signArbitrary`, `signAndBroadcast` (QoreX integrations kit) |
| Deployed on testnet | `AllowanceVault` `0x724a3d08647c2F623c4Ed1187c5773ca2e5B2cDf` (`qor1wf9r6zry0shky0zw6yv8c4mnegh9ktxl82xr6n`), deploy `0xc7ac6423fc4430a9c375b75883522c0b97446c8552f0796b3b81522cd2fa394a` |
| A hybrid-signed transaction | Funding allowance #2 from QoreX: `8986F5CB3582F6AC99444596681F39991AF4F604125BBDCBD1C5C178C605DCE8`, checked with `inspectTransaction` before the vault credited it |
| PQC checked in a contract | `pqcKeyStatus` (proof of possession required) and `pqcVerify` in `checkOpen`, `checkChange`, `checkClose`, `checkPay` and every write |

### Testnet transactions (qorechain-diana, EVM chain 9800)

| What | Hash |
|---|---|
| Vault deployment | `0xc7ac6423fc4430a9c375b75883522c0b97446c8552f0796b3b81522cd2fa394a` |
| Allowance #1 opened (demo owner, signed with its ML-DSA-87 key) | `0x5f921e1da79110618f6ba4042d8b6c3508644761dc06a4eb93238288dde7078b` |
| Its funding (hybrid-signed) | `668B2773711F958DFB511B02AE5F511EA3227481B3EB76476DB9451FC1EBCD56` |
| First payment, 0.3 QOR, signed in QoreX | `0xa6ae6c42ccb768d3e1b36d11e7016d633515dae62b1696ff8fadf8a830ccf1e7` |
| Allowance #2 opened from the Give page | `0x42a48c2e901e140939af7604076f8766dd6fda765339f55996d6e9aecb5a6a76` |
| Its funding from QoreX (hybrid-signed) | `8986F5CB3582F6AC99444596681F39991AF4F604125BBDCBD1C5C178C605DCE8` |

| Account | Address |
|---|---|
| Relayer (window scoped to the vault) | `qor1283jyqrye52ej7r3rm7xpet0djvwv8deyhsfsk` |
| Demo owner | `qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j` |
| Test owner and spender | `qor1drjmey88nldc5zztyqtpq3unncgsf9gdc40345` |

## Security in short

An independent AI security review, with what was fixed and what remains, is in
[docs/AI_SECURITY_REVIEW.md](docs/AI_SECURITY_REVIEW.md).

The full model is in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

- **Only signatures move money.** The relayer submits and pays gas; it cannot sign for the owner or the spender.
- **The relayer cannot invent money.** It can credit an allowance only with QOR the vault holds and has not
  allocated (`address(this).balance − totalHeld`), and each funding transfer only once.
- **The relayer's window is scoped** to the vault (`allowed_targets`), so a leak of its classical key reaches nothing else.
- **Every signed request is bound** to its allowance, amount, recipient, a one-time nonce, an expiry (≤ 1 hour) and the vault address.
- **No owner, no upgrade path, no database.** The vault is the record.

## Run it yourself

```bash
# contracts: 35 tests, every signature a real ML-DSA-87 signature (one fuzzed)
cd contracts && pnpm install && pnpm run forge-std && forge test

# web + API (the Vite dev server runs the same handlers as Vercel)
cd web && pnpm install
pnpm test                         # 104 tests
cp .env.example .env.local        # RELAYER_MNEMONIC, DEMO_MNEMONIC
pnpm dev                          # http://localhost:5191
```

The Foundry tests install stand-ins for the precompiles with `vm.etch`. The `pqcVerify` stand-in runs a real
ML-DSA-87 verification through `vm.ffi` (the QoreChain pqc kit), so a test passes only if the cryptography holds.

## Credits

- Scaffolded with [create-qorechain-dapp](https://www.npmjs.com/package/create-qorechain-dapp) 0.14.0.
- QoreChain kits: `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/qoresign`, `@qorechain/qorex-types`, `@qorechain/pqc`.
- Open source: viem, React, Vite, cosmjs-types, @cosmjs/stargate, @scure/base, Foundry, forge-std, esbuild, vitest.
- Fonts: DM Serif Display, IBM Plex Sans and IBM Plex Mono (SIL Open Font Licence, via Fontsource).
- Built with AI assistance: see [AI_USAGE.md](AI_USAGE.md).
