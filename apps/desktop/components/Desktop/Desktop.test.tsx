// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemNode } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";
// Sets up the translations, and removes the rendered components after every test
import "@/test/view";
import type { SystemAPIs } from "../OperatingSystem";
import type { Window } from "../WindowManagement/WindowCompositor";
import { Desktop } from "./Desktop";

type FolderViewProps = {
  directory: string,
  apis: SystemAPIs,
  onFileOpen: (file: FileSystemNode) => void
};

// The icons are opened based on their position, which isn't available in jsdom. So show a list of links instead
vi.mock("../Folder/FolderView", () => ({
  default: ({ directory, apis, onFileOpen }: FolderViewProps) => {
    const nodes = unwrap(apis.fileSystem.getDirectory(directory))?.children.toArray().map(entry => entry.node) ?? [];

    return nodes.map(node => <a key={node.id} role="link" onClick={() => onFileOpen(node)}>{node.name}</a>);
  }
}));

// The emulator is an external script, which can't be loaded in jsdom
vi.mock("@/components/DosEmulator/DosEmulator", () => ({ default: () => "The DOS emulator" }));

// Without the config of Next.js, every image logs a warning about its quality
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => alt }));

describe("Desktop", () => {
  const Path = '/Users/joey/Desktop/';

  let desktop: TestDesktop;

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class {
      public observe() {}
      public disconnect() {}
    });

    desktop = createDesktop();
    // Always started by the operating system
    desktop.manager.open('/Applications/Finder.app');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function renderDesktop() {
    return render(<Desktop windowCompositor={desktop.compositor} manager={desktop.manager} apis={desktop.apis} />);
  }

  // Waits until the window is visible, as its component is loaded dynamically
  async function open(path: string): Promise<Window> {
    const existing = desktop.windows();
    const amount = getWindows().length;

    act(() => { desktop.manager.open(path); });
    await vi.waitFor(() => { expect(getWindows()).toHaveLength(amount + 1); });

    const window = desktop.windows().find(window => !existing.includes(window));
    if (!window) { throw new Error(`No window has been opened for ${path}`); }

    return window;
  }

  function getWindows(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>('[data-window-root]')];
  }

  // The titles of the visible windows, the window at the front is the last one
  function titles(): (string | null | undefined)[] {
    return getWindows()
      .sort((a, b) => +a.style.zIndex - +b.style.zIndex)
      .map(window => window.querySelector('span')?.textContent);
  }

  it.each(['readme', 'my notes', 'my  notes', 'my "notes"', "it's", 'back\\slash'])("opens the icon of a file with the name '%s'", async (name) => {
    const directory = unwrap(desktop.fileSystem.getDirectory(Path));
    if (!directory) { throw new Error("The desktop directory is missing"); }

    if (name !== 'readme') { desktop.fileSystem.addTextFile(directory, name, 'content', true); }

    renderDesktop();

    const links = await screen.findAllByRole("link");
    const link = links.find(link => link.textContent === name);
    if (!link) { throw new Error(`There is no icon for ${name}`); }

    fireEvent.click(link);

    expect(desktop.windows()).toMatchObject([{ args: `${Path}${name}.txt` }]);
    expect(desktop.windows()[0].application.config().appName).toBe('Notes.app');
  });

  it.each([
    ['Algorithms.app', "Sorting"],
    ['Calculator.app', "AC"],
    ['Contact.app', "Name"],
    ['Doom.app', "The DOS emulator"],
    ['Finder.app', "Favorites"],
    ['Image.app', "There is no image to load"],
    ['Notes.app', "Save"],
    ['Skills.app', "Programming languages"]
  ])("shows the content of %s in its window", async (appName, content) => {
    renderDesktop();
    await open(`/Applications/${appName}`);

    await vi.waitFor(() => { expect(getWindows()[0].textContent).toContain(content); });
  });

  describe("windows", () => {
    let calculator: Window;
    let contact: Window;

    beforeEach(async () => {
      renderDesktop();

      calculator = await open('/Applications/Calculator.app');
      contact = await open('/Applications/Contact.app');
    });

    it("shows all the opened windows", () => {
      expect(titles()).toEqual(['Calculator', 'Contact']);
    });

    it("only updates the window that has been changed", () => {
      act(() => { desktop.compositor.update({ ...calculator, title: 'Renamed' }); });

      expect(titles()).toEqual(['Renamed', 'Contact']);
    });

    it("brings a window to the front when it is focused", () => {
      act(() => { desktop.compositor.focus(calculator.id); });

      expect(titles()).toEqual(['Contact', 'Calculator']);
    });

    it("removes a window when it is closed", () => {
      act(() => { desktop.compositor.close(calculator.id); });
      expect(titles()).toEqual(['Contact']);

      act(() => { desktop.compositor.close(contact.id); });
      expect(titles()).toEqual([]);
    });

    // React handles the events after all of them have been sent, so the window is already gone at that point
    it("handles a window that is closed right after it has been opened", () => {
      act(() => {
        desktop.manager.open('/Applications/Skills.app');
        desktop.compositor.close(desktop.windows()[2].id);
      });

      expect(titles()).toEqual(['Calculator', 'Contact']);
    });

    it("handles a window that is closed right after it has been updated", () => {
      act(() => {
        desktop.compositor.update(calculator);
        desktop.compositor.close(calculator.id);
      });

      expect(titles()).toEqual(['Contact']);
    });
  });

  it("uses its size to place the windows", async () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(605);
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(1024);
    renderDesktop();

    await open('/Applications/Notes.app');
    const window = await open('/Applications/Notes.app');

    // There is no room left to move it to the right
    expect(window).toMatchObject({ x: 0, y: 210 });
  });

  it("stops listening to the windows once it is removed", () => {
    const subscribe = vi.spyOn(desktop.compositor, "subscribe");
    const unsubscribe = vi.spyOn(desktop.compositor, "unsubscribe");

    const { unmount } = renderDesktop();
    const [listener] = subscribe.mock.calls[0];
    expect(unsubscribe).not.toHaveBeenCalled();

    unmount();
    expect(unsubscribe).toHaveBeenCalledWith(listener);
  });
});
