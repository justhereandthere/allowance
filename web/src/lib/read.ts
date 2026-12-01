// Reads straight from the chain in the browser (the EVM JSON-RPC answers CORS).
import { qorechainTestnet } from "@qorechain/evm";
import { bech32 } from "@scure/base";
import { bytesToHex, createPublicClient, hexToBytes, http, type Hex } from "viem";
import { EVM_RPC, PQC_STATUS, VAULT } from "./chain.js";
import { vaultAbi } from "./vaultAbi.js";

export const client = createPublicClient({ chain: qorechainTestnet, transport: http(EVM_RPC, { batch: true, retryCount: 2 }) });

export const toEvm = (qor: string): Hex => bytesToHex(bech32.decodeToBytes(qor).bytes);
export const toQor = (hex: Hex) => bech32.encode("qor", bech32.toWords(hexToBytes(hex)));
export const isQor = (s: string) => {
  try {
    return s.startsWith("qor1") && bech32.decodeToBytes(s).bytes.length === 20;
  } catch {
    return false;
  }
};

const v = <T,>(functionName: string, args: readonly unknown[] = []) =>
  client.readContract({ address: VAULT, abi: vaultAbi, functionName: functionName as never, args: args as never }) as Promise<T>;

export type Allowance = {
  owner: Hex;
  spender: Hex;
  limit: bigint;
  perPayment: bigint;
  period: number;
  frozen: boolean;
  closed: boolean;
  start: number;
  periodIndex: number;
  spentThisPeriod: bigint;
  held: bigint;
  totalPaid: bigint;
  payments: number;
};
export type Payment = { to: Hex; amount: bigint; at: number };

export const allowanceOf = (id: bigint) => v<readonly [Allowance, readonly Hex[]]>("allowanceOf", [id]);
export const available = (id: bigint) => v<readonly [bigint, bigint]>("available", [id]);
export const spentThisPeriod = (id: bigint) => v<bigint>("spentThisPeriod", [id]);
export const paymentsOf = (id: bigint) => v<readonly Payment[]>("paymentsOf", [id, 0n, 200n]);
export const allowancesOwnedBy = (a: Hex) => v<readonly bigint[]>("allowancesOwnedBy", [a]);
export const allowancesFor = (a: Hex) => v<readonly bigint[]>("allowancesFor", [a]);
export const count = () => v<bigint>("count");
export const totalHeld = () => v<bigint>("totalHeld");
export const ruleAllows = (id: bigint, to: Hex, amount: bigint) => v<number>("ruleAllows", [id, to, amount]);

export type OpenReq = { owner: Hex; spender: Hex; limit: bigint; perPayment: bigint; period: number; recipients: Hex[]; nonce: Hex; expiry: bigint };
export const openMessage = (r: OpenReq) => v<string>("openMessage", [r]);
export const payMessage = (p: { id: bigint; to: Hex; amount: bigint; nonce: Hex; expiry: bigint }) => v<string>("payMessage", [p]);
export const changeMessage = (c: { id: bigint; limit: bigint; perPayment: bigint; period: number; recipients: Hex[]; frozen: boolean; nonce: Hex; expiry: bigint }) =>
  v<string>("changeMessage", [c]);
export const closeMessage = (c: { id: bigint; nonce: Hex; expiry: bigint }) => v<string>("closeMessage", [c]);

const pqcAbi = [
  {
    type: "function",
    name: "pqcKeyStatus",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [
      { name: "registered", type: "bool" },
      { name: "algorithmId", type: "uint8" },
      { name: "pubkey", type: "bytes" },
      { name: "possessionProven", type: "bool" },
    ],
  },
] as const;

export async function keyStatus(account: Hex) {
  const [registered, , , proven] = await client.readContract({ address: PQC_STATUS, abi: pqcAbi, functionName: "pqcKeyStatus", args: [account] });
  return { registered, proven };
}
export const balance = (a: Hex) => client.getBalance({ address: a });

/** JSON for the API: bigints as decimal strings. */
export const jsonSafe = (o: unknown) => JSON.parse(JSON.stringify(o, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));
