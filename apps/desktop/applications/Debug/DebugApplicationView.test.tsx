// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { addDebugAppToFileSystem } from "@/apis/FileSystem/FileSystem";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import DebugApplicationView from "./DebugApplicationView";

it("plays a sound when clicking on the button", () => {
  const desktop = createDesktop();
  const play = vi.spyOn(desktop.apis.sound, "play");
  addDebugAppToFileSystem(desktop.fileSystem);

  openView(desktop, '/Applications/Debug.app', DebugApplicationView);
  fireEvent.click(screen.getByRole("button"));

  expect(play).toHaveBeenCalledExactlyOnceWith('/sounds/meow.mp3', 0.25);
});
