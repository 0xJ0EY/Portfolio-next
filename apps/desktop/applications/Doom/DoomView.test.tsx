// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import DosEmulator from "@/components/DosEmulator/DosEmulator";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import DoomView from "./DoomView";

vi.mock("@/components/DosEmulator/DosEmulator", () => ({ default: vi.fn(() => null) }));

it("starts the game in the emulator", () => {
  const desktop = createDesktop();
  openView(desktop, '/Applications/Doom.app', DoomView);

  expect(DosEmulator).toHaveBeenCalledWith({
    gameLocation: '/games/doom.jsdos',
    soundService: desktop.apis.sound
  });
});
