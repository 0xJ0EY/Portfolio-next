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

  // The output has to stay the same between releases, not just within a single run
  it.each([
    ["", [0.961405191803351, 0.21966408262960613, 0.6460839887149632]],
    ["seed", [0.9367527104914188, 0.0679422018583864, 0.9853161729406565]],
    ["Hello world", [0.3148252982646227, 0.593010620214045, 0.889115137513727]]
  ])("generates a known sequence for the seed '%s'", (seed, expected) => {
    expect(generate(seed, 3)).toEqual(expected);
  });

  it("scales the values to the range", () => {
    const expected = generate("seed", 10).map(value => 10 + (value ?? 0) * 20);

    expect(generate("seed", 10, 10, 30)).toEqual(expected);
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

  it.each([
    [2, 1, "The minimum value must be below the maximum value"],
    [1, 1, "The minimum value cannot equal the maximum value"]
  ])("returns an error for the range %d to %d", (min, max, message) => {
    expect(new PRNG("seed").random(min, max)).toEqual({ ok: false, value: new Error(message) });
  });
});
