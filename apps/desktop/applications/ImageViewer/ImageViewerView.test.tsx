// @vitest-environment jsdom
import { act, cleanup, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import type { FileSystemImage } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import ImageViewerView from "./ImageViewerView";

const Cheems = '/Users/joey/Trash/Cheems.png';

describe("ImageViewerView", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
  });

  function getCheems(): FileSystemImage {
    const image = unwrap(desktop.fileSystem.getImage(Cheems));
    if (!image) { throw new Error("The image is missing"); }

    return image;
  }

  it("shows the image", () => {
    const window = openView(desktop, Cheems, ImageViewerView);
    const image = screen.getByRole<HTMLImageElement>("img", { name: "A lovely debug image" });

    expect(decodeURIComponent(image.src)).toContain('/images/temp.png');
    expect(window.title).toBe(`${Cheems} - Image`);
    // Otherwise the browser drags the image, instead of the window
    expect(image.draggable).toBe(false);
  });

  it("updates the title when the image is renamed", () => {
    const window = openView(desktop, Cheems, ImageViewerView);
    const onWindowEvent = vi.fn();
    desktop.compositor.subscribe(onWindowEvent);

    act(() => { desktop.fileSystem.renameNode(getCheems(), 'Doge'); });

    expect(window.title).toBe('/Users/joey/Trash/Doge.png - Image');
    expect(onWindowEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'update_window', windowId: window.id }));
  });

  it("stops following the image once it is no longer shown", () => {
    const window = openView(desktop, Cheems, ImageViewerView);

    cleanup();
    desktop.fileSystem.renameNode(getCheems(), 'Doge');

    expect(window.title).toBe(`${Cheems} - Image`);
  });

  it("ignores a renamed image when its window has just been closed", () => {
    const window = openView(desktop, Cheems, ImageViewerView);

    act(() => {
      window.application.compositor.close(window.id);
      desktop.fileSystem.renameNode(getCheems(), 'Doge');
    });

    expect(window.title).toBe(`${Cheems} - Image`);
  });

  it("doesn't show an image when it doesn't exist", () => {
    openView(desktop, '/Applications/Image.app /Users/joey/missing.png', ImageViewerView);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/There is no image to load/)).toBeNull();
  });

  it("shows instructions when it is opened without an image", () => {
    openView(desktop, '/Applications/Image.app', ImageViewerView);

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/There is no image to load/)).toBeDefined();
  });
});
