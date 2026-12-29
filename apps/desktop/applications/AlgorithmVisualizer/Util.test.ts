import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adjacentEdges, equals, pointToString, shuffleArray, sleep } from "./Util";

describe("points", () => {
  it("are equal when both coordinates match", () => {
    expect(equals({ x: 1, y: 2 }, { x: 1, y: 2 })).toBe(true);
    expect(equals({ x: 1, y: 2 }, { x: 2, y: 2 })).toBe(false);
    expect(equals({ x: 1, y: 2 }, { x: 1, y: 1 })).toBe(false);
  });

  it("have a unique string representation", () => {
    expect(pointToString({ x: 1, y: 12 })).toBe('x1;y12');
    expect(pointToString({ x: 11, y: 2 })).toBe('x11;y2');
  });

  it("have four adjacent edges", () => {
    expect(adjacentEdges({ x: 5, y: 5 })).toEqual([{ x: 5, y: 6 }, { x: 6, y: 5 }, { x: 5, y: 4 }, { x: 4, y: 5 }]);
  });
});

describe("shuffleArray", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("orders the entries by random numbers", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0.5).mockReturnValueOnce(0.9).mockReturnValueOnce(0.1);

    expect(shuffleArray(['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
  });

  it("keeps all the entries, without modifying the input", () => {
    const input = [1, 2, 3, 4, 5];
    const result = shuffleArray(input);

    expect(input).toEqual([1, 2, 3, 4, 5]);
    expect(result.toSorted()).toEqual(input);
  });
});

describe("sleep", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("resolves after the given time", async () => {
    const callback = vi.fn();
    void sleep(50).then(callback);

    await vi.advanceTimersByTimeAsync(49);
    expect(callback).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(callback).toHaveBeenCalledOnce();
  });
});
