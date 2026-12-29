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

  function createView(values: number[]): SortView {
    return new SortView(values.map(value => ({ value, color: 'white' })));
  }

  function getColors(view: SortView): string[] {
    return Array.from({ length: view.size() }, (_, index) => view.entry(index).color);
  }

  async function finish(sorting: Promise<void>): Promise<void> {
    await vi.runAllTimersAsync();
    await sorting;
  }

  // Runs until the algorithm is finished, and returns the different colors that have been shown
  async function watchColors(algorithm: SortingAlgorithmEntrypoint, view: SortView): Promise<string[][]> {
    let isFinished = false;
    const sorting = algorithm(view, abortController.signal).then(() => { isFinished = true; });
    const frames: string[][] = [];

    while (!isFinished) {
      const colors = getColors(view);
      if (colors.join() !== frames.at(-1)?.join()) { frames.push(colors); }

      await vi.advanceTimersByTimeAsync(1);
    }

    await sorting;

    return frames;
  }

  // Running all the timers fails when an algorithm never finishes
  async function sort(algorithm: SortingAlgorithmEntrypoint, values: number[]): Promise<number[]> {
    const view = createView(values);
    await finish(algorithm(view, abortController.signal));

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

  it.each([...algorithms, ["bogo sort", bogoSort] as const])("%s removes the colors when it is finished", async (_, algorithm) => {
    const view = createView([3, 1, 2]);
    await finish(algorithm(view, abortController.signal));

    expect(getColors(view)).toEqual(['white', 'white', 'white']);
  });

  it.each([
    ["bubble sort", getAlgorithm(BubbleSort)],
    ["quick sort", getAlgorithm(QuickSort)]
  ])("%s only highlights the entries that are being swapped", async (_, algorithm) => {
    const frames = await watchColors(algorithm, createView([6, 5, 4, 3, 2, 1]));

    expect(Math.max(...frames.map(colors => colors.filter(color => color !== 'white').length))).toBe(2);
  });

  it("heap sort only highlights the current path through the heap", async () => {
    const values = Array.from({ length: 31 }, (_, index) => index);
    const frames = await watchColors(getAlgorithm(HeapSort), createView(values));

    // The heap has five levels, and the last entry is swapped with the first one before going through them
    expect(Math.max(...frames.map(colors => colors.filter(color => color !== 'white').length))).toBeLessThanOrEqual(6);
  });

  it("merge sort highlights the part that is being merged", async () => {
    const frames = await watchColors(getAlgorithm(MergeSort), createView([4, 3, 2, 1]));

    expect(frames.filter(colors => colors.includes('green'))).toEqual([
      ['green', 'green', 'white', 'white'],
      ['white', 'white', 'green', 'green'],
      ['green', 'white', 'white', 'green'],
      ['green', 'red', 'white', 'green'],
      ['green', 'red', 'red', 'green']
    ]);
  });

  it("merge sort goes through all the entries, even if these are already sorted", async () => {
    const view = createView([1, 2, 3, 4]);
    await finish(getAlgorithm(MergeSort)(view, abortController.signal));

    expect(view.accessIndicesList).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
  });

  it.each([
    // The largest value is always moved to the end
    ["heap sort", getAlgorithm(HeapSort), [1, 0]],
    ["bubble sort", getAlgorithm(BubbleSort), []]
  ])("%s doesn't swap equal values unnecessarily", async (_, algorithm, expected) => {
    const view = createView([1, 1]);
    await finish(algorithm(view, abortController.signal));

    expect(view.accessIndicesList).toEqual(expected);
  });

  describe("bogo sort", () => {
    it("removes the colors of the verification before shuffling", async () => {
      const view = createView([1, 3, 2]);
      const sorting = bogoSort(view, abortController.signal);
      expect(getColors(view)).toEqual(['green', 'red', 'white']);

      await vi.advanceTimersByTimeAsync(4);
      expect(getColors(view)).toEqual(['white', 'white', 'white']);

      await finish(sorting);
    });

    it("shuffles every entry once before verifying again", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0.5);
      const view = createView([1, 3, 2]);
      await finish(bogoSort(view, abortController.signal));

      // It is verified until the second entry, shuffled from the end to the start, and then entirely verified
      expect(view.accessIndicesList).toEqual([1, 2, 1, 1, 1, 1, 2, 2]);
    });
  });

  // Merge sort finishes the part that it is merging, as the entries that are already replaced would be lost otherwise
  it.each([
    ["bubble sort", getAlgorithm(BubbleSort)],
    ["heap sort", getAlgorithm(HeapSort)],
    ["quick sort", getAlgorithm(QuickSort)],
    ["bogo sort", bogoSort]
  ])("%s doesn't start another swap after it is aborted", async (_, algorithm) => {
    // Abort at different moments, to cover the different phases of the algorithms
    for (let time = 5; time <= 100; time += 5) {
      const view = createView([1, 2, 3, 7, 6, 5, 4]);
      const swap = vi.spyOn(view, "swap");
      const abortController = new AbortController();

      const sorting = algorithm(view, abortController.signal);
      await vi.advanceTimersByTimeAsync(time);
      abortController.abort();

      const amountOfSwaps = swap.mock.calls.length;
      await finish(sorting);

      expect(swap).toHaveBeenCalledTimes(amountOfSwaps);
    }
  });

  it.each([...algorithms, ["bogo sort", bogoSort] as const])("%s stops when it is aborted", async (_, algorithm) => {
    const values = [6, 5, 4, 3, 2, 1];
    const view = createView(values);

    const sorting = algorithm(view, abortController.signal);
    await vi.advanceTimersByTimeAsync(15);
    abortController.abort();
    await finish(sorting);

    // It isn't sorted yet, but all of the values should still be there
    expect(getValues(view)).not.toEqual(values.toSorted());
    expect(getValues(view).toSorted()).toEqual(values.toSorted());
  });
});
