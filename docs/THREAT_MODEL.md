# Allowance threat model

What Allowance protects: **QOR put into an allowance leaves the vault only as the owner's rule allows, only
when the spender signs for it, or back to the owner when the owner closes it.**

## Parties

| Party | Holds | Trusted for |
|---|---|---|
| Owner | QoreX account (secp256k1 + ML-DSA-87) | Writing the rule |
| Spender | QoreX account (secp256k1 + ML-DSA-87) | Their own payments |
| Relayer | An eth-native account with its own ML-DSA-87 key | Reporting funding transfers; paying gas |
| AllowanceVault | Allowances, payments, used nonces and transfers | Every signature and every rule check |
| QoreChain | `pqcKeyStatus`, `pqcVerify`, the key registry | Key registration and signature verification |

## Attacks

| # | Attack | Result | Why |
|---|---|---|---|
| 1 | Q-Day: a thief recovers the spender's secp256k1 key | Refused, `BadSignature` | Each payment needs an ML-DSA-87 signature by the key on chain; QoreChain won't let a classical signature replace it. |
| 2 | Spend past the limit, the per-payment cap or the recipient list | Refused | `_ruleAllows` in `checkPay` and again in `pay`. |
| 3 | Redirect or re-price a signed payment | Refused, `BadSignature` | Recipient, amount, allowance, nonce, expiry and vault are inside the signed text the vault rebuilds. |
| 4 | Replay a payment | Refused, `NonceUsed` | Every request's nonce is burned on first use. |
| 5 | The spender raises their own limit, unfreezes, or closes to pocket the rest | Refused, `BadSignature` | Changes and closes must be signed by the owner's key; closing pays the owner, never the caller. |
| 6 | The relayer credits money that never arrived | Refused, `NotFunded` | `credit ≤ address(this).balance − totalHeld`. |
| 7 | The relayer credits one transfer twice, or to two allowances | Refused, `FundAlreadyUsed` | `fundUsed[tx]`. |
| 8 | The relayer credits someone else's deposit to the wrong allowance | Detectable, bounded | The server credits a transfer only if its memo names the request (or allowance) and, for opening, its signer is the owner. The vault cannot read native memos, so this check is the server's; a compromised relayer could misroute unallocated QOR, never QOR already held by an allowance. |
| 9 | The relayer's secp256k1 key leaks | Contained | Its EVM window is scoped to the vault with a small cap; everything it can submit is checked by the vault. It could refuse service. |
| 10 | Old or long-lived signatures | Refused, `Expired` / `TooLong` | Requests are valid for at most an hour. |
| 11 | Dust or zero payments | Refused, `BadAmount` | Amounts must be whole uqor. |

## Known limits

- Any rule change, a freeze included, starts a new period: freezing and unfreezing resets what was spent this
  period. A v2 keeps the counters when limit and period are unchanged (AI review F-2).
- A funding transfer whose `open` fails (an expired request, say) stays unallocated in the vault until the
  relayer credits it back to its sender; the vault has no refund function (F-1).
- A signed but unused request stays valid until its expiry, at most an hour (F-5).
- No per-IP rate limit on the API; on testnet a flood costs test QOR only (F-3).

- Testnet only: `pqcVerify` and `pqcKeyStatus` are not active on mainnet yet.
- A refused payment is not stored on chain (a revert stores nothing); the page shows refusals from the current session.
- Payments go to EVM addresses; a native-only recipient receives them as an ordinary balance.
