# Changelog

## 2 December 2026

- Independent AI security review: no way found to take QOR held in an allowance; every finding reproduced,
  then fixed or documented ([docs/AI_SECURITY_REVIEW.md](docs/AI_SECURITY_REVIEW.md)).
- Internal error text stays in the server log.
- Docs corrected: a payment the rule forbids is refused by the vault's `checkPay` before anything is written.
- Known limits of the deployed vault added to the threat model.

## 1 December 2026

- `AllowanceVault` deployed on diana; give, spend, freeze, change, close and top up, each an ML-DSA-87
  signature the vault checks with `pqcVerify`.
- Try-it-now demo allowance, passbook design, demo video.
- 139 tests: 35 contract (real ML-DSA-87 via `vm.ffi`), 104 web.
