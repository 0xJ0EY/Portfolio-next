import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { PRNG } from "@/data/PRNG";
import { SubViewParams } from "../../AlgorithmVisualizerView";
import { SortingAlgorithmContainerProps, SortingAlgorithmEntrypoint } from "../Containers/Containers";
import { SortView } from "../Containers/SortingView";
import BogoSort from "./BogoSort";
import BubbleSort from "./BubbleSort";
import HeapSort from "./HeapSort";
import MergeSort from "./MergeSort";
import QuickSort from "./QuickSort";

// The algorithms are only passed to the container, so return its props instead of rendering it
vi.mock("../Containers/SortingAlgorithmContainer", () => {
  const SortingAlgorithmContainer = (props: SortingAlgorithmContainerProps) => props;

  return { SortingAlgorithmContainer };
});

function getAlgorithm(component: (params: SubViewParams) => unknown): SortingAlgorithmEntrypoint {
  const params = { algorithmOptions: {} } as SubViewParams;

  return (component(params) as SortingAlgorithmContainerProps).entrypoint;
}

describe("sorting algorithms", () => {
  let abortController: AbortController;

  beforeEach(() => {
    vi.useFakeTimers();
    abortController = new AbortController();

    const rng = new PRNG("sorting");
    vi.spyOn(Math, "random").mockImplementation(() => unwrap(rng.random()) ?? 0);
  });

  afterEach(() => {
    abortController.abort();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function getValues(view: SortView): number[] {
    return Array.from({ length: view.size() }, (_, index) => view.entryValue(index));
  }

  // Running all the timers fails when an algorithm never finishes
  async function sort(algorithm: SortingAlgorithmEntrypoint, values: number[]): Promise<number[]> {
    const view = new SortView(values.map(value => ({ value, color: 'white' })));

    const sorting = algorithm(view, abortController.signal);
    await vi.runAllTimersAsync();
    await sorting;

    return getValues(view);
  }

  const algorithms: [string, SortingAlgorithmEntrypoint][] = [
    ["bubble sort", getAlgorithm(BubbleSort)],
    ["heap sort", getAlgorithm(HeapSort)],
    ["merge sort", getAlgorithm(MergeSort)],
    ["quick sort", getAlgorithm(QuickSort)]
  ];

  const bogoSort = getAlgorithm(BogoSort);

  describe.each(algorithms)("%s", (_, algorithm) => {
    it.each([
      ["randomly distributed", [4, 0, 6, 2, 5, 1, 3]],
      ["already sorted", [0, 1, 2, 3, 4]],
      ["reversed", [6, 5, 4, 3, 2, 1]],
      ["a single value", [1]]
    ])("sorts values that are %s", async (_, values) => {
      expect(await sort(algorithm, values)).toEqual(values.toSorted((a, b) => a - b));
    });
  });

  it.each(algorithms.filter(([name]) => name !== "quick sort"))("%s sorts duplicate values", async (_, algorithm) => {
    expect(await sort(algorithm, [2, 1, 2, 1])).toEqual([1, 1, 2, 2]);
  });

  // FIXME: Known bug, partition() keeps swapping two values that are equal to the pivot. Replace it.fails with it once fixed.
  it.fails("quick sort sorts duplicate values", async () => {
    expect(await sort(getAlgorithm(QuickSort), [2, 1, 2, 1])).toEqual([1, 1, 2, 2]);
  });

  it("bogo sort sorts a few values", async () => {
    expect(await sort(bogoSort, [2, 1])).toEqual([1, 2]);
    expect(await sort(bogoSort, [3, 1, 2])).toEqual([1, 2, 3]);
  });

  // FIXME: Known bug, the shuffle never keeps a value in place, which makes it impossible to reach every order. Replace it.fails with it once fixed.
  it.fails("bogo sort sorts reversed values", async () => {
    expect(await sort(bogoSort, [3, 2, 1])).toEqual([1, 2, 3]);
  });

  it.each([...algorithms, ["bogo sort", bogoSort] as const])("%s stops when it is aborted", async (_, algorithm) => {
    const values = [6, 5, 4, 3, 2, 1];
    const view = new SortView(values.map(value => ({ value, color: 'white' })));

    const sorting = algorithm(view, abortController.signal);
    await vi.advanceTimersByTimeAsync(15);
    abortController.abort();
    await vi.runAllTimersAsync();
    await sorting;

    // It isn't sorted yet, but all of the values should still be there
    expect(getValues(view)).not.toEqual(values.toSorted());
    expect(getValues(view).toSorted()).toEqual(values.toSorted());
  });
});
