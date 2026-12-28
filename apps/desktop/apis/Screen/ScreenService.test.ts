import { describe, expect, it, vi } from "vitest";
import { ScreenResolution, ScreenService } from "./ScreenService";

describe("ScreenResolution", () => {
  it.each([[699, true], [700, false]])("with a width of %d is a mobile device: %s", (width, expected) => {
    expect(new ScreenResolution(width, 1000).isMobileDevice()).toBe(expected);
  });
});

describe("ScreenService", () => {
  it("has no resolution until it has been set", () => {
    expect(new ScreenService().getResolution()).toBeNull();
  });

  it("stores the resolution and notifies its observers", () => {
    const service = new ScreenService();
    const observer = vi.fn();

    service.subscribe(observer);
    service.setResolution(1920, 1080);

    expect(service.getResolution()).toEqual(new ScreenResolution(1920, 1080));
    expect(observer).toHaveBeenCalledExactlyOnceWith(service.getResolution());
  });
});
