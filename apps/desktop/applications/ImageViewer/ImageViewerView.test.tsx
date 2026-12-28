// @vitest-environment jsdom
import { act, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { unwrap } from "result";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import ImageViewerView from "./ImageViewerView";

const Cheems = '/Users/joey/Trash/Cheems.png';

describe("ImageViewerView", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
  });

  it("shows the image", () => {
    const window = openView(desktop, Cheems, ImageViewerView);
    const image = screen.getByRole<HTMLImageElement>("img", { name: "A lovely debug image" });

    expect(decodeURIComponent(image.src)).toContain('/images/temp.png');
    expect(window.title).toBe(`${Cheems} - Image`);
  });

  it("updates the title when the image is renamed", () => {
    const window = openView(desktop, Cheems, ImageViewerView);
    const image = unwrap(desktop.fileSystem.getImage(Cheems));

    act(() => { if (image) { desktop.fileSystem.renameNode(image, 'Doge'); } });

    expect(window.title).toBe('/Users/joey/Trash/Doge.png - Image');
  });

  it("shows instructions when it is opened without an image", () => {
    openView(desktop, '/Applications/Image.app', ImageViewerView);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/There is no image to load/)).toBeDefined();
  });
});
