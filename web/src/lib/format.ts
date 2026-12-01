import { QOR, UQOR } from "./chain.js";

export const short = (s: string, head = 8, tail = 6) => (s.length > head + tail + 1 ? `${s.slice(0, head)}…${s.slice(-tail)}` : s);

/** 18-decimal wei as QOR, up to 6 decimals, with thousands separators. */
export function qor(wei: bigint): string {
  const neg = wei < 0n;
  const v = neg ? -wei : wei;
  const whole = (v / QOR).toLocaleString("en-US");
  const frac = ((v % QOR) / UQOR).toString().padStart(6, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}

/** "2.5" → wei. Refuses more than 6 decimals, negatives and junk. Returns null if unreadable. */
export function parseQor(text: string): bigint | null {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,6})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * QOR + BigInt(f.padEnd(6, "0")) * UQOR;
}

/** wei → uqor, for native transfers. */
export const toUqor = (wei: bigint) => wei / UQOR;

export const ago = (unix: number, now = Date.now() / 1000) => {
  const s = Math.max(0, Math.floor(now - unix));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** "in 3 days", "in 5 hours", "in 12 minutes". */
export const until = (unix: number, now = Date.now() / 1000) => {
  const s = Math.max(0, Math.floor(unix - now));
  if (s >= 86400) return `in ${Math.round(s / 86400)} day${Math.round(s / 86400) === 1 ? "" : "s"}`;
  if (s >= 3600) return `in ${Math.round(s / 3600)} hour${Math.round(s / 3600) === 1 ? "" : "s"}`;
  return `in ${Math.max(1, Math.round(s / 60))} minute${Math.round(s / 60) === 1 ? "" : "s"}`;
};

export const date = (unix: number) =>
  new Date(unix * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** A fresh 32-byte request number from the browser's CSPRNG. */
export function freshNonce(): `0x${string}` {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Signed requests are valid for 30 minutes (the vault accepts at most an hour). */
export const expirySoon = () => BigInt(Math.floor(Date.now() / 1000) + 30 * 60);
