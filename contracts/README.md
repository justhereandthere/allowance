# AllowanceVault

Scaffolded with `create-qorechain-dapp` (foundry template). Deployed on diana at
`0x724a3d08647c2F623c4Ed1187c5773ca2e5B2cDf`. See the [root README](../README.md) for the design.

```bash
pnpm install && pnpm run forge-std
forge test          # 35 tests, real ML-DSA-87 through vm.ffi
```

Deploy: `pnpm window register` (once), `pnpm window open`, then
`forge create src/AllowanceVault.sol:AllowanceVault --rpc-url qorechain_testnet --private-key <key> --broadcast --constructor-args <attester> qorechain-diana`.
