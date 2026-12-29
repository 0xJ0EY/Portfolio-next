import { describe, expect, it } from "vitest";
import {
  pointIndexInsideAnyRectangles,
  pointInsideAnyRectangles,
  pointInsideRectangle,
  pointMagnitude,
  Rectangle,
  rectangleAnyIntersection,
  rectangleIntersection
} from "./math";

const rect: Rectangle = { x1: 0, x2: 10, y1: 0, y2: 10 };
const overlapping: Rectangle = { x1: 5, x2: 15, y1: 5, y2: 15 };
const touching: Rectangle = { x1: 10, x2: 20, y1: 0, y2: 10 };
const distant: Rectangle = { x1: 50, x2: 60, y1: 50, y2: 60 };

describe("rectangle intersection", () => {
  it.each([
    ["overlapping", overlapping, true],
    ["touching", touching, false],
    ["distant", distant, false]
  ])("handles %s rectangles", (_, other, expected) => {
    expect(rectangleIntersection(rect, other)).toBe(expected);
    expect(rectangleIntersection(other, rect)).toBe(expected);
  });

  it("requires an overlap on both axes", () => {
    expect(rectangleIntersection(rect, { ...rect, y1: 50, y2: 60 })).toBe(false);
  });

  it("can check multiple rectangles", () => {
    expect(rectangleAnyIntersection(rect, [distant, overlapping])).toBe(true);
    expect(rectangleAnyIntersection(rect, [distant])).toBe(false);
  });
});

describe("point inside rectangle", () => {
  it.each([
    ["the center", { x: 5, y: 5 }, true],
    ["the left edge", { x: 0, y: 5 }, false],
    ["the right edge", { x: 10, y: 5 }, false],
    ["the top edge", { x: 5, y: 0 }, false],
    ["the bottom edge", { x: 5, y: 10 }, false],
    ["a point to the right", { x: 11, y: 5 }, false],
    ["a point above", { x: 5, y: -1 }, false]
  ])("only matches points within the edges: %s", (_, point, expected) => {
    expect(pointInsideRectangle(point, rect)).toBe(expected);
  });

  it("can check multiple rectangles", () => {
    const point = { x: 55, y: 55 };

    expect(pointInsideAnyRectangles(point, [rect, distant])).toBe(true);
    expect(pointIndexInsideAnyRectangles(point, [rect, distant])).toBe(1);

    expect(pointInsideAnyRectangles(point, [rect])).toBe(false);
    expect(pointIndexInsideAnyRectangles(point, [rect])).toBe(-1);
  });
});

describe("pointMagnitude", () => {
  it("is the distance between two points", () => {
    expect(pointMagnitude({ x: 1, y: 1 }, { x: 4, y: 5 })).toBe(5);
    expect(pointMagnitude({ x: 4, y: 5 }, { x: 1, y: 1 })).toBe(5);
  });
});
