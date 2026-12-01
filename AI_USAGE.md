# How AI was used to build Allowance

Allowance was built by **Claude Code** (Anthropic's coding agent, model Claude Opus 5.5) working in the
terminal, on the live testnet and in the browser, with one human setting direction and the bar. This file is
the full record: how the work was split, how the agent worked, how its output was checked, what went wrong,
and what the agent could not do.

## At a glance

| | |
|---|---|
| Agent | Claude Code, Claude Opus 5.5, with shell, file, browser (AppleScript into Chrome) and screen access |
| Human | Chose the idea, set the bar ("crazy standard", no AI-slop design, more than 100 tests), approved every QoreX signature and transfer |
| Time | Built and shipped on 1 December 2026; reviewed and hardened the same day |
| Code | About 4,700 lines (Solidity, TypeScript, CSS), excluding the generated ABI and libraries |
| Tests | 139: 35 Foundry tests (every signature real ML-DSA-87, one fuzzed) and 104 vitest tests |
| On chain | The agent deployed the vault, made and funded the relayer and demo owner, opened and paid allowances, and showed the vault refusing payments its rule forbids |
| Commits | Every commit is authored by the human's account; commits the agent wrote carry a `Co-Authored-By: Claude` line |

## Who did what

| The agent | The human |
|---|---|
| Proposed Allowance (pocket money whose rule the chain enforces, every spend an ML-DSA-87 signature) | Chose it, and asked for more than 100 tests partway through |
| Designed `AllowanceVault.sol`: rules, periods, caps, recipients, freeze, change, close, top-up | Set the quality bar |
| Wrote the contract and its tests, the Vercel functions, the server modules, the pages, the "passbook" design and the docs | Approved every QoreX action the agent requested in the human's wallet |
| Generated, funded and key-registered the relayer and the demo owner, deployed, opened the first allowances | Funded the demo owner from the human's own testnet QOR |
| Produced the demo video end to end and filled in the fest project page | Posted the video on X; reviewed the flows and the submission |

## How the agent worked

1. **Design from the chain's constraints.** Ordinary QoreX accounts sign native transactions and messages
   but cannot send EVM transactions. So spending had to be signed messages relayed to a contract, and
   funding had to be ordinary QoreX transfers into the contract's address.
2. **Prove the risky assumption first.** Before writing any server code, the agent sent a native transfer
   to the deployed vault's `qor1` address and read the contract's EVM balance back: the money arrives. Only
   then did it build funding on plain hybrid-signed QoreX transfers.
3. **A contract that trusts nobody it doesn't have to.** The relayer can credit an allowance only with QOR
   the vault holds and has not allocated (`address(this).balance − totalHeld`), and each funding transfer
   only once. Even a compromised relayer cannot invent money or spend anyone's allowance.
4. **The vault writes every signed text.** `openMessage`, `payMessage`, `changeMessage` and `closeMessage`
   are built on chain and read by the page, so QoreX shows, and the vault checks, the same bytes, binding
   amount, recipient, allowance, a one-time nonce, an expiry of at most an hour and the vault's address.
5. **Tests with real cryptography.** The `pqcVerify` stand-in runs real FIPS 204 ML-DSA-87 through
   `vm.ffi`. The web suite tests every refusal path and checks that the page's list of refusals matches the
   Solidity enum one for one, so the two cannot drift.
6. **Warn before signing, refuse anyway.** The page asks the vault's free `ruleAllows` before
   anyone signs. If someone signs anyway, the server runs the vault's own `checkPay` against the deployed
   contract, which refuses it before anything is written, and the ledger stamps it **REFUSED**. The agent
   signed a 0.6 QOR payment that the vault refused this way with `OverPaymentCap`.
7. **End to end on testnet, through the real wallet.** The agent drove QoreX in Chrome: a demo allowance
   opened by the demo owner's ML-DSA-87 signature, a 0.3 QOR payment signed in QoreX, the refused 0.6 QOR
   payment, and an allowance opened from the Give page and funded with a hybrid-signed transfer from the
   human's wallet. The hashes are in the README.
8. **Visual review.** Every page was screenshotted and fixed before committing.

## The demo video, made by the agent

- **Recording:** the agent drove the flows in Chrome while recording with `ffmpeg` (cropped and scaled to
  1920×1080), logging each scene's start.
- **QoreX popups:** QoreX's approval windows live on their own macOS space and record as black, so the agent
  detected those frames by brightness and composited the cropped popup over a still of the page.
- **Captions:** HTML rendered by headless Chrome to transparent PNGs, overlaid per scene.
- **Music:** original, synthesized by the agent in Python (numpy), loudness-normalized to −23 LUFS.

## The AI as an independent security reviewer

On the last day the building agent did not grade its own work. It started a separate reviewer agent with
read-only access, the code and the docs, and none of the builder's conclusions. The reviewer was asked for
findings tied to a `file:line` with a concrete attack, and for at least eight attacks the code already stops.

The reviewer reported no way to take QOR held in an allowance, plus 3 Medium, 3 Low and 2 Info findings. The agent reproduced each one, fixed the error leak, corrected a false claim in its own docs (refused payments are dry-run refusals, not on-chain ones), and documented the limits of the deployed vault that would need a redeploy (a freeze resets the period; a failed open strands its funding).

The full report, finding by finding, is [docs/AI_SECURITY_REVIEW.md](docs/AI_SECURITY_REVIEW.md). The loop has three steps:

1. An independent AI review.
2. The building agent reproduces each finding in the code.
3. A fix with a test, or a documented limit, then deploy and a production smoke test.

That loop is how AI was used on correctness, not only on speed.

## Bugs the agent caught

| What | How | Fix |
|---|---|---|
| `until()` printed "in 1 minutes" for a time already passed | A unit test | Clamp to one minute and pluralise properly |
| An API test passed without running the handler (the work only runs as the response stream is read) | Reviewing why a deliberately broken handler still passed | Tests read the whole stream |
| Vercel's CommonJS build cannot load the kits' ESM-only crypto | Carried over from Bouncer's first deploy | Prebuilt ESM bundles through the Build Output API |

## What the agent could not do, or did not do

- It acted in the human's QoreX wallet only on testnet and only with the password the human gave it.
- It did not post publicly in the human's name; the human posted the video.
- `pqcVerify` and `pqcKeyStatus` are testnet-only today, so Allowance is a testnet app; the README says so.

## Reproduce it

```bash
cd contracts && pnpm install && pnpm run forge-std && forge test     # 35, real ML-DSA-87 via vm.ffi
cd ../web && pnpm install && pnpm test                                 # 104
```
