import { describe, expect, it } from "vitest";
import { fitFor, fmtBytes, pickRecommended } from "./recommend";
import { OLLAMA_MODELS } from "../types";

describe("local model recommendations", () => {
  it("rates fit against RAM", () => {
    expect(fitFor({ minRamGb: 8, recRamGb: 12 }, 8)).toBe("ok");
    expect(fitFor({ minRamGb: 8, recRamGb: 8 }, 7.9)).toBe("best");
    expect(fitFor({ minRamGb: 16, recRamGb: 24 }, 8)).toBe("heavy");
    expect(fitFor({ minRamGb: 8, recRamGb: 8 }, 0)).toBe("unknown");
  });
  it("picks the best model that fits", () => {
    expect(pickRecommended(OLLAMA_MODELS, 8)).toBe("gemma4:e2b-it-qat");
    expect(pickRecommended(OLLAMA_MODELS, 16)).toBe("gemma4:e4b-it-qat");
    expect(pickRecommended(OLLAMA_MODELS, 64)).toBe("translategemma:27b");
    expect(pickRecommended(OLLAMA_MODELS, 4)).toBeNull();
  });
  it("formats sizes", () => {
    expect(fmtBytes(3.3e9)).toBe("3.3 GB");
    expect(fmtBytes(444_538_567)).toBe("445 MB");
  });
});
