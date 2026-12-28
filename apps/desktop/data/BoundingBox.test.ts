import { describe, expect, it } from "vitest";
import { BoundingBox } from "./BoundingBox";
import { TouchData, TouchElement } from "./TouchData";

describe("BoundingBox", () => {
  it("calculates its dimensions", () => {
    const box = new BoundingBox(10, 20, 13, 24);

    expect(box.width()).toBe(3);
    expect(box.height()).toBe(4);
    expect(box.diagonal()).toBe(5);
    expect(box.center()).toEqual({ x: 11.5, y: 22 });
  });

  it("has no size for a single touch", () => {
    const box = BoundingBox.fromTouchData(new TouchData("start", [new TouchElement(5, 8)]));

    expect(box).toEqual(new BoundingBox(5, 8, 5, 8));
    expect(box.diagonal()).toBe(0);
  });

  it("encloses all the touches, regardless of their order", () => {
    const touches = [new TouchElement(30, 5), new TouchElement(-10, 40), new TouchElement(0, 0)];
    const box = BoundingBox.fromTouchData(new TouchData("move", touches));

    expect(box).toEqual(new BoundingBox(-10, 0, 30, 40));
  });
});
