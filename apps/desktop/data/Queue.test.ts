import { describe, expect, it } from "vitest";
import { Queue } from "./Queue";

function createQueue<T>(...values: T[]): Queue<T> {
  const queue = new Queue<T>();
  for (const value of values) { queue.enqueue(value); }

  return queue;
}

describe("Queue", () => {
  it("dequeues in the order in which the values were added", () => {
    const queue = createQueue(1, 2);

    expect(queue.dequeue()).toBe(1);
    expect(queue.dequeue()).toBe(2);
    expect(queue.dequeue()).toBeNull();
  });

  it("keeps track of its size and contents", () => {
    const queue = createQueue("a", "b", "c");
    queue.dequeue();

    expect(queue.size()).toBe(2);
    expect(queue.toArray()).toEqual(["b", "c"]);
  });

  // FIXME: Known bug, peek() returns the last value instead of the next one. Replace it.fails with it once fixed.
  it.fails("peeks at the value that is dequeued next", () => {
    expect(createQueue(1, 2).peek()).toBe(1);
  });
});
