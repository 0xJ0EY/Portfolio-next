import { describe, expect, it } from "vitest";
import { SubViewParams } from "../../AlgorithmVisualizerView";
import { AlgorithmOptions, getAlgorithmOptions } from "./Containers";

function createParams(algorithmOptions: AlgorithmOptions | null): SubViewParams {
  return { algorithmOptions } as SubViewParams;
}

describe("getAlgorithmOptions", () => {
  it("returns the options that are passed to the algorithm", () => {
    const options: AlgorithmOptions = {
      sorting: { dataGenerationStrategy: 'randomly-distributed', amountOfEntries: 50 },
      pathFinding: { dataGenerationStrategy: 'maze', width: 40, height: 20 }
    };

    expect(getAlgorithmOptions(createParams(options))).toBe(options);
  });

  it("requires the options", () => {
    expect(() => getAlgorithmOptions(createParams(null))).toThrow("An algorithm can't be opened without its options");
  });
});
