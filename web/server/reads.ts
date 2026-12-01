// Read-only access to the vault, kept apart from the relayer so light functions bundle viem alone.
import { qorechainTestnet } from "@qorechain/evm";
import { createPublicClient, http, type Hex } from "viem";
import { EVM_RPC, VAULT } from "../src/lib/chain.js";
import { vaultAbi } from "../src/lib/vaultAbi.js";

export const publicClient = createPublicClient({ chain: qorechainTestnet, transport: http(EVM_RPC, { retryCount: 2 }) });

export type OpenRequest = {
  owner: Hex;
  spender: Hex;
  limit: bigint;
  perPayment: bigint;
  period: number;
  recipients: Hex[];
  nonce: Hex;
  expiry: bigint;
};
export type ChangeRequest = { id: bigint; limit: bigint; perPayment: bigint; period: number; recipients: Hex[]; frozen: boolean; nonce: Hex; expiry: bigint };
export type CloseRequest = { id: bigint; nonce: Hex; expiry: bigint };
export type PayRequest = { id: bigint; to: Hex; amount: bigint; nonce: Hex; expiry: bigint };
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

export const read = <T>(functionName: string, args: readonly unknown[] = []) =>
  publicClient.readContract({ address: VAULT, abi: vaultAbi, functionName: functionName as never, args: args as never }) as Promise<T>;

export const openMessage = (r: OpenRequest) => read<string>("openMessage", [r]);
export const changeMessage = (c: ChangeRequest) => read<string>("changeMessage", [c]);
export const closeMessage = (c: CloseRequest) => read<string>("closeMessage", [c]);
export const payMessage = (p: PayRequest) => read<string>("payMessage", [p]);
export const checkOpen = (r: OpenRequest, sig: Hex) => read<number>("checkOpen", [r, sig]);
export const checkChange = (c: ChangeRequest, sig: Hex) => read<number>("checkChange", [c, sig]);
export const checkClose = (c: CloseRequest, sig: Hex) => read<number>("checkClose", [c, sig]);
export const checkPay = (p: PayRequest, sig: Hex) => read<number>("checkPay", [p, sig]);
export const allowanceOf = (id: bigint) => read<readonly [Allowance, readonly Hex[]]>("allowanceOf", [id]);
export const allowancesFor = (spender: Hex) => read<readonly bigint[]>("allowancesFor", [spender]);
export const unallocated = () => read<bigint>("unallocated");
export const fundUsed = (tx: Hex) => read<boolean>("fundUsed", [tx]);
