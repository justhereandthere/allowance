// Requests arrive as JSON with amounts and ids as decimal strings; turn them into the vault's types,
// refusing anything malformed before it reaches the chain.
import { Refusal } from "./http.js";
import { evmOf } from "./checks.js";
import type { ChangeRequest, CloseRequest, OpenRequest, PayRequest } from "./reads.js";

const big = (v: unknown, what: string): bigint => {
  if (typeof v !== "string" || !/^\d{1,40}$/.test(v)) throw new Refusal(`${what} is not a whole number.`);
  return BigInt(v);
};
const nonce = (v: unknown): `0x${string}` => {
  if (typeof v !== "string" || !/^0x[0-9a-f]{64}$/.test(v)) throw new Refusal("The request number is malformed.");
  return v as `0x${string}`;
};
const period = (v: unknown): number => {
  if (v !== 0 && v !== 1 && v !== 2) throw new Refusal("The period must be a day, a week or a month.");
  return v;
};
const recipients = (v: unknown): `0x${string}`[] => {
  if (!Array.isArray(v) || v.length > 3) throw new Refusal("Name at most three people.");
  return v.map((a) => evmOf(String(a)));
};
type J = Record<string, unknown>;

export const openRequest = (j: J): OpenRequest => ({
  owner: evmOf(String(j.owner)),
  spender: evmOf(String(j.spender)),
  limit: big(j.limit, "The limit"),
  perPayment: big(j.perPayment ?? "0", "The payment cap"),
  period: period(j.period),
  recipients: recipients(j.recipients ?? []),
  nonce: nonce(j.nonce),
  expiry: big(j.expiry, "The expiry"),
});

export const changeRequest = (j: J): ChangeRequest => ({
  id: big(j.id, "The allowance number"),
  limit: big(j.limit, "The limit"),
  perPayment: big(j.perPayment ?? "0", "The payment cap"),
  period: period(j.period),
  recipients: recipients(j.recipients ?? []),
  frozen: j.frozen === true,
  nonce: nonce(j.nonce),
  expiry: big(j.expiry, "The expiry"),
});

export const closeRequest = (j: J): CloseRequest => ({ id: big(j.id, "The allowance number"), nonce: nonce(j.nonce), expiry: big(j.expiry, "The expiry") });

export const payRequest = (j: J): PayRequest => ({
  id: big(j.id, "The allowance number"),
  to: evmOf(String(j.to)),
  amount: big(j.amount, "The amount"),
  nonce: nonce(j.nonce),
  expiry: big(j.expiry, "The expiry"),
});
