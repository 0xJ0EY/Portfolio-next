import { unwrap } from "result";
import { describe, expect, it } from "vitest";
import { PRNG } from "./PRNG";

function generate(seed: string, amount: number, min?: number, max?: number) {
  const prng = new PRNG(seed);

  return Array.from({ length: amount }, () => unwrap(prng.random(min, max)));
}

describe("PRNG", () => {
  it("generates the same sequence for the same seed", () => {
    expect(generate("seed", 10)).toEqual(generate("seed", 10));
  });

  it("generates another sequence for another seed", () => {
    expect(generate("seed", 10)).not.toEqual(generate("other", 10));
  });

  it("generates different values within a sequence", () => {
    expect(new Set(generate("seed", 100)).size).toBe(100);
  });

  it.each([[0, 1], [-5, 5], [100, 101]])("stays between %d and %d", (min, max) => {
    for (const value of generate("seed", 1000, min, max)) {
      expect(value).toBeGreaterThanOrEqual(min);
      expect(value).toBeLessThan(max);
    }
  });

  it.each([[2, 1], [1, 1]])("returns an error for the range %d to %d", (min, max) => {
    expect(new PRNG("seed").random(min, max).ok).toBe(false);
  });
});
