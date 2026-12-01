// What the page and the server agree on. No secrets: this file is shipped to the browser.

export const CHAIN_ID = "qorechain-diana";
export const EVM_RPC = "https://evm-testnet.qore.host";
export const REST = "https://api-testnet.qore.host";
export const RPC = "https://rpc-testnet.qore.host";

/** AllowanceVault on the diana testnet, in both encodings. */
export const VAULT = "0x724a3d08647c2F623c4Ed1187c5773ca2e5B2cDf" as const;
export const VAULT_QOR = "qor1wf9r6zry0shky0zw6yv8c4mnegh9ktxl82xr6n";
export const VAULT_DEPLOY_TX = "0xc7ac6423fc4430a9c375b75883522c0b97446c8552f0796b3b81522cd2fa394a";
/** The relayer: reports transfers into the vault and pays the gas. It can sign for nobody. */
export const RELAYER_EVM = "0x51E3220064CD159978711EFc60E56F6C98E61dB9" as const;
export const RELAYER_QOR = "qor1283jyqrye52ej7r3rm7xpet0djvwv8deyhsfsk";
/** The demo owner: gives any visitor a small allowance to try. */
export const DEMO_QOR = "qor1nzj0ddveswlhp3nsen7j5zul0snqz7hdwulc7j";
export const DEMO_EVM = "0x98A4f6B59983bf70C670cCfD2a0B9F7C26017Aed" as const;

export const PQC_VERIFY = "0x0000000000000000000000000000000000000a01" as const;
export const PQC_STATUS = "0x0000000000000000000000000000000000000a02" as const;

/** 1 QOR on the EVM lane (18 decimals) and 1 uqor, the smallest native amount. */
export const QOR = 10n ** 18n;
export const UQOR = 10n ** 12n;

export const PERIODS = ["day", "week", "month"] as const;
export type PeriodName = (typeof PERIODS)[number];

/** The memo of a transfer that funds a new allowance: it names the signed request, so it funds that one only. */
export const fundMemo = (nonce: string) => `Allowance fund · request ${nonce.slice(2, 14)}`;
/** The memo of a transfer that tops up allowance #id. */
export const topUpMemo = (id: bigint | number | string) => `Allowance top-up · #${id}`;

export const explorerTx = (hash: string) =>
  `https://explore.qore.network/tx/${hash.startsWith("0x") && hash.length === 66 && !/[A-F]/.test(hash) ? hash : hash.replace(/^0x/, "").toUpperCase()}?network=testnet`;
export const explorerAddress = (addr: string) => `https://explore.qore.network/address/${addr}?network=testnet`;

/** AllowanceVault.Refusal, in words. Index = enum value. */
export const REFUSALS = [
  { code: "None", title: "Accepted", detail: "Every check passed." },
  { code: "Expired", title: "This request has expired", detail: "Signed requests are valid for a short time. Sign again." },
  { code: "TooLong", title: "Valid for too long", detail: "A signed request may be valid for an hour at most." },
  { code: "NonceUsed", title: "Already used", detail: "Each signed request works once. A copy of it is a replay, and the vault refuses it." },
  { code: "NoAllowance", title: "No such allowance", detail: "It does not exist, or its owner has closed it." },
  { code: "NoKey", title: "No post-quantum key on chain", detail: "The account has not registered an ML-DSA-87 key. QoreX registers it with the account's first transaction." },
  { code: "KeyNotProven", title: "Key registered without proof", detail: "The ML-DSA-87 key was registered without a proof of possession." },
  { code: "BadSignature", title: "The ML-DSA-87 signature does not verify", detail: "pqcVerify refused it: the text was changed, or someone other than the right person signed." },
  { code: "Frozen", title: "Frozen", detail: "The owner has frozen this allowance. Nothing can be spent until they unfreeze it." },
  { code: "OverLimit", title: "Over the limit", detail: "That is more than is left of this period's limit." },
  { code: "OverPaymentCap", title: "Too much in one payment", detail: "The rule caps how much a single payment can be." },
  { code: "RecipientNotAllowed", title: "Not someone this allowance can pay", detail: "The owner named who this allowance may pay, and this address is not on the list." },
  { code: "NotEnoughFunds", title: "Not enough in the allowance", detail: "The allowance holds less than this. The owner can top it up." },
  { code: "BadAmount", title: "Not a valid amount", detail: "Amounts must be above zero, in steps of 0.000001 QOR." },
  { code: "BadRule", title: "That rule makes no sense", detail: "A limit is needed, a payment cap cannot be above the limit, and at most three people can be named." },
  { code: "FundAlreadyUsed", title: "That transfer was already counted", detail: "Each transfer funds an allowance once." },
  { code: "NotFunded", title: "The money has not arrived", detail: "The vault has not received that much QOR yet." },
] as const;

/** The 2:06 demo, as posted on X. */
export const DEMO_VIDEO = "https://x.com/mcgrodeth/status/2127750366179561588";
