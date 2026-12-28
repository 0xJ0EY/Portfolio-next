import { describe, expect, it } from "vitest";
import { TouchData, TouchElement } from "./TouchData";

function createTouchData(...points: [number, number][]): TouchData {
  return new TouchData("move", points.map(([x, y]) => new TouchElement(x, y)));
}

describe("TouchData", () => {
  it("is created from the touches of a touch event", () => {
    const event = { touches: [{ clientX: 1, clientY: 2 }, { clientX: 3, clientY: 4 }] };
    const data = TouchData.fromTouchEvent("start", event as unknown as TouchEvent);

    expect(data).toEqual(new TouchData("start", [new TouchElement(1, 2), new TouchElement(3, 4)]));
  });

  it("compares the amount of touches", () => {
    const data = createTouchData([0, 0], [10, 10]);

    expect(data.hasTouchesDown(2)).toBe(true);
    expect(data.hasTouchesDown(1)).toBe(false);
    expect(data.hasMoreTouchesDownThan(1)).toBe(true);
    expect(data.hasMoreTouchesDownThan(2)).toBe(false);
  });

  it("averages the coordinates of all the touches", () => {
    expect(createTouchData([0, 10], [10, 20], [20, 60]).pointerCoordinates()).toEqual({ x: 10, y: 30 });
  });

  it("calculates the bounding box of its touches", () => {
    expect(createTouchData([5, 6], [1, 9]).boundingBox()).toMatchObject({ x1: 1, y1: 6, x2: 5, y2: 9 });
  });
});
