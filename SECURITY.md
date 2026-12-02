# Security policy

Allowance runs on the QoreChain **testnet** (diana) and holds test QOR only. If you find a way to move QOR out
of an allowance without the spender's or owner's ML-DSA-87 signature, past the rule, or to credit QOR the vault
never received, please report it.

## Reporting

Open a [private security advisory](https://github.com/justhereandthere/allowance/security/advisories/new) with the
transaction hashes or the exact request.

## In scope

- `contracts/src/AllowanceVault.sol` (deployed at `0x724a3d08647c2F623c4Ed1187c5773ca2e5B2cDf`)
- the API in `web/api` and `web/server`: funding checks, the relayer
- the pages in `web/src` where they build or show what a person signs

## Reviews

An independent AI security review (1 December 2026) and what was done about each finding:
[docs/AI_SECURITY_REVIEW.md](docs/AI_SECURITY_REVIEW.md). The threat model is [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).
