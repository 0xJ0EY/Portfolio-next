import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SortView, verifySort } from "./SortingView";

function createView(...values: number[]): SortView {
  return new SortView(values.map(value => ({ value, color: 'white' })));
}

function getValues(view: SortView): number[] {
  return Array.from({ length: view.size() }, (_, index) => view.entryValue(index));
}

function getColors(view: SortView): string[] {
  return Array.from({ length: view.size() }, (_, index) => view.entry(index).color);
}

describe("SortView", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  async function finish<T>(action: Promise<T>): Promise<T> {
    await vi.runAllTimersAsync();
    return action;
  }

  it("knows the highest value", () => {
    const view = createView(1, 5, 3);
    expect(view.getHighestValue()).toBe(5);

    view.setData([{ value: 2, color: 'white' }]);
    expect(view.getHighestValue()).toBe(2);
    expect(view.size()).toBe(1);
  });

  it("can swap entries", async () => {
    const view = createView(1, 2, 3);
    await finish(view.swap(0, 2));

    expect(getValues(view)).toEqual([3, 2, 1]);
    expect(getColors(view)).toEqual(['red', 'white', 'red']);
    expect(view.accessIndicesList).toEqual([0, 2]);
  });

  it("can replace an entry", async () => {
    const view = createView(1, 2);
    await finish(view.set(0, { value: 5, color: 'white' }, 'green'));

    expect(getValues(view)).toEqual([5, 2]);
    expect(getColors(view)).toEqual(['green', 'white']);
    expect(view.accessIndicesList).toEqual([0]);
  });

  it("marks a replaced entry as red by default", async () => {
    const view = createView(1, 2);
    await finish(view.set(1, { value: 5, color: 'white' }));

    expect(getColors(view)).toEqual(['white', 'red']);
  });

  it("can change the time that it takes to access an entry", async () => {
    const view = createView(1, 2);
    view.setDelay(20);
    expect(view.getDelay()).toBe(20);

    const callback = vi.fn();
    void view.set(0, { value: 5, color: 'white' }).then(callback);

    await vi.advanceTimersByTimeAsync(19);
    expect(callback).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(callback).toHaveBeenCalledOnce();
  });

  it("only has to be rendered again after a change", () => {
    const view = createView(1, 2);
    expect(view.rerender()).toBe(false);

    view.mark(0, 'red');
    expect(view.rerender()).toBe(true);
    expect(view.rerender()).toBe(false);

    view.cleanColors();
    expect(getColors(view)).toEqual(['white', 'white']);
    expect(view.rerender()).toBe(true);
  });

  describe("verifySort", () => {
    it("marks all the entries when they are sorted", async () => {
      const view = createView(1, 2, 2, 3);

      expect(await finish(verifySort(view, new AbortController().signal))).toBe(true);
      expect(getColors(view)).toEqual(['green', 'green', 'green', 'green']);
      expect(view.accessIndicesList).toEqual([1, 2, 3, 3]);
    });

    it("shows which entry is being verified", async () => {
      const view = createView(1, 2, 3);
      const verifying = verifySort(view, new AbortController().signal);
      expect(getColors(view)).toEqual(['green', 'red', 'white']);

      await vi.advanceTimersByTimeAsync(4);
      expect(getColors(view)).toEqual(['green', 'green', 'red']);

      await finish(verifying);
    });

    it("fails when the entries aren't sorted", async () => {
      expect(await finish(verifySort(createView(1, 3, 2), new AbortController().signal))).toBe(false);
    });

    it("fails when it is aborted", async () => {
      expect(await finish(verifySort(createView(1, 2, 3), AbortSignal.abort()))).toBe(false);
    });
  });
});
