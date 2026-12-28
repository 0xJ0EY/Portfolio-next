import { describe, expect, it } from "vitest";
import { Camera } from "./Camera";

describe("Camera.handleParentResponse", () => {
  /* eslint-disable @typescript-eslint/naming-convention */
  const camera = Camera.handleParentResponse({
    method: "camera_zoom_distance_response",
    min_distance: 1,
    max_distance: 2,
    current_distance: 3,
    horizontal_offset: 4,
    max_horizontal_offset: 5,
    vertical_offset: 6,
    max_vertical_offset: 7
  });
  /* eslint-enable @typescript-eslint/naming-convention */

  it("reads the zoom", () => {
    expect(camera.zoom).toEqual({ min: 1, max: 2, current: 3 });
  });

  it("reads the horizontal offset", () => {
    expect(camera.horizontal).toEqual({ current: 4, max: 5 });
  });

  it("reads the vertical offset", () => {
    expect(camera.vertical).toEqual({ current: 6, max: 7 });
  });
});
