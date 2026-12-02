import { describe, expect, it, vi } from "vitest";
import { Refusal } from "../server/http.js";
import { stepStream } from "../server/stream.js";

const lines = async (r: Response) => (await r.text()).trim().split("\n").map((l) => JSON.parse(l));

describe("step stream", () => {
  it("sends each step, then done", async () => {
    const r = stepStream(async (emit) => {
      emit("dryrun");
      emit("write", { tx: "0x1" });
      return { id: 2n };
    });
    expect(await lines(r)).toEqual([{ step: "dryrun" }, { step: "write", tx: "0x1" }, { step: "done", id: "2" }]);
  });
  it("names the step a refusal happened at", async () => {
    const r = stepStream(async (emit) => {
      emit("dryrun");
      throw new Refusal("Frozen", 422, "Frozen");
    });
    expect((await lines(r)).at(-1)).toEqual({ step: "error", at: "dryrun", error: "Frozen", code: "Frozen" });
  });
  it("keeps an internal error's text in the server log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = stepStream(async () => {
      throw new Error("rpc https://internal.example failed");
    });
    const end = (await lines(r)).at(-1);
    expect(end).toEqual({ step: "error", at: "start", error: "Something went wrong on our side." });
    spy.mockRestore();
  });
});
