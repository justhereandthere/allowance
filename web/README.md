# Allowance web and API

Scaffolded with `create-qorechain-dapp` (viem-wagmi template). Pages read the vault over the EVM JSON-RPC; the
API runs as Vercel Functions (`api/`), locally inside the Vite dev server.

| Route | What |
|---|---|
| `/` | Landing |
| `/give` | Write a rule, sign it, fund it with a hybrid-signed transfer, open it |
| `/try` | A demo allowance in one click |
| `/a/:id` | The passbook: pay (spender), top up (anyone), freeze, change, close (owner) |
| `/mine` | Allowances you give and receive |

`pnpm dev` (port 5191), `pnpm test` (104 tests), `pnpm deploy` (prebuilt Build Output to Vercel).
