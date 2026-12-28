// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { Terminal } from "@xterm/xterm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import TerminalApplicationView from "./TerminalApplicationView";
import { TerminalManager } from "./TerminalManager";

// jsdom doesn't support the canvas, which is used by xterm to parse colors
vi.hoisted(() => { HTMLCanvasElement.prototype.getContext = () => null; });

// Rendering the terminal isn't supported by jsdom, its behaviour is covered by the tests of the TerminalManager
vi.mock("@xterm/xterm");
vi.mock("./TerminalManager");

describe("TerminalApplicationView", () => {
  let desktop: TestDesktop;
  let window: Window;

  beforeEach(() => {
    vi.useFakeTimers();

    desktop = createDesktop();
    window = openView(desktop, '/Applications/Terminal.app', TerminalApplicationView);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("starts and focuses the terminal", () => {
    const [terminal] = vi.mocked(Terminal).mock.instances;
    const [manager] = vi.mocked(TerminalManager).mock.instances;

    expect(manager.bind).toHaveBeenCalledOnce();
    expect(terminal.focus).toHaveBeenCalledOnce();
  });

  it("focuses the terminal when the window is focused", () => {
    const [terminal] = vi.mocked(Terminal).mock.instances;
    desktop.manager.open('/Applications/Notes.app');
    vi.mocked(terminal.focus).mockClear();

    desktop.compositor.focus(window.id);
    vi.runAllTimers();

    expect(terminal.focus).toHaveBeenCalledOnce();
  });

  it("disposes the terminal when the window is closed", () => {
    const [manager] = vi.mocked(TerminalManager).mock.instances;
    cleanup();

    expect(manager.dispose).toHaveBeenCalledOnce();
  });
});
