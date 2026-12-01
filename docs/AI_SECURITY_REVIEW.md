# AI security review

**Date:** 1 December 2026.
**Reviewer:** an independent Claude Code subagent (Claude Opus 5.5).
**Scope:** `AllowanceVault.sol`, every API route, the server modules, the Give flow and the built bundle, read-only.

The reviewer got the code and the docs, not the builder's conclusions. The building agent reproduced every
finding before acting on it.

**Headline:** the reviewer found no way for a spender, a stranger or the API to take QOR held in an allowance. The
findings are about stranded funds, a rule-reset subtlety, availability and documentation.

## Findings and what was done

| ID | Severity | Finding | Status |
|---|---|---|---|
| F-1 | Medium | A funding transfer whose `open` fails (for example, the signed request expired while the page sat open) leaves QOR unallocated in the vault, with no refund path except the relayer crediting it by hand. | **Documented.** A contract refund path would need a redeploy of a vault that already holds funds the day before submission. Operators can return such QOR through `open`/`topUp` to its sender. |
| F-2 | Medium | Any rule change, freeze included, starts a new period, so freeze then unfreeze resets what was spent this period. | **Documented** as a known limit of the deployed vault. The fix for a v2 is to keep the period counters when the limit and period are unchanged. |
| F-3 | Medium | Unauthenticated endpoints let anyone spend relayer gas with tiny valid payments. | **Documented.** On testnet this costs test QOR only. Rate limiting needs a shared store. |
| F-4 | Low | Staggered `/api/demo` calls can give one account two demo allowances. | Documented. |
| F-5 | Low | A signed but unused request stays valid until it expires (at most an hour), even after a later owner change. | Documented. The v2 fix is a per-allowance rule version inside the signed text. |
| F-6 | Low | Internal error text was returned to callers. | **Fixed.** Details stay in the server log. |
| F-7 | Info | The README and the guide said refused payments are refused "on chain". In fact the vault's `checkPay` runs as a dry run against the deployed contract, and nothing is written. | **Fixed** in README, TRY_IT and AI_USAGE. |
| F-8 | Info | `unallocated()` would revert if the balance ever fell below `totalHeld`. No path in this code causes that. | Noted. |

## What the reviewer confirmed holds (17 attacks; selection)

- **Replay:** nonces are global and burned before effects.
- **Changed payments:** a payment can't be redirected or re-priced, because the vault rebuilds every field into the signed text.
- **Amounts:** sub-uqor amounts can't make the text ambiguous.
- **Spender powers:** a spender can't raise their limit or close to themselves.
- **Reentrancy:** none, because effects happen before transfers and every write is `onlyAttester`.
- **Funding:** the vault won't credit QOR it never received (`NotFunded`) or the same transfer twice (`FundAlreadyUsed`). Another owner's funding transfer can't be stolen, because the server requires the transfer's signer to be the signer of the request.

## Result

104 web tests and 35 contract tests pass. The fixes were deployed to https://allowance-qore.vercel.app.
