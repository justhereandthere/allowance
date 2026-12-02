import { describe, expect, it, vi } from "vitest";
import { Refusal, guarded } from "../server/http.js";
import { stepStream } from "../server/stream.js";

describe("errors", () => {
  it("a refusal is shown as it is", async () => {
    const r = await guarded(async () => {
      throw new Refusal("Over the limit", 422, "OverLimit");
    });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: "Over the limit", code: "OverLimit" });
  });
  it("an internal error's text never reaches the caller", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await guarded(async () => {
      throw new Error("Missing environment variable DEMO_MNEMONIC");
    });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("DEMO_MNEMONIC");
    spy.mockRestore();
  });
});
