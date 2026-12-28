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

  it.each(algorithms)("%s sorts duplicate values", async (_, algorithm) => {
    expect(await sort(algorithm, [2, 1, 2, 1])).toEqual([1, 1, 2, 2]);
  });

  // There is no guarantee that it ever finishes, but the sorted order should be reachable from every other order
  it.each([[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]])("bogo sort sorts %d, %d, %d", async (...values) => {
    expect(await sort(bogoSort, values)).toEqual([1, 2, 3]);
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
