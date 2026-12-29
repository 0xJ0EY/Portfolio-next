// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemDirectory, FileSystemNode } from "@/apis/FileSystem/FileSystem";
import type { SystemAPIs } from "@/components/OperatingSystem";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import FinderView from "./FinderView";
import styles from "./FinderView.module.css";

type FolderViewProps = {
  directory: string,
  apis: SystemAPIs,
  onFileOpen: (file: FileSystemNode, isRelocated: boolean) => void
};

// The icons are opened based on their position, which isn't available in jsdom. So show a list of links instead
vi.mock("@/components/Folder/FolderView", () => ({
  default: function FolderView({ directory, apis, onFileOpen }: FolderViewProps) {
    const result = apis.fileSystem.getDirectory(directory);
    const nodes = result.ok ? result.value.children.toArray().map(entry => entry.node) : [];

    // The view follows the directory that is shown when it is relocated
    useEffect(() => {
      if (!result.ok) { return; }

      return apis.fileSystem.subscribe(result.value, (event) => {
        if (event.kind === 'delete') { onFileOpen(event.parent, true); }
        if (event.kind === 'rename') { onFileOpen(result.value, true); }
      });
    });

    return nodes.map(node => <a key={node.id} role="link" onClick={() => onFileOpen(node, false)}>{node.name}</a>);
  }
}));

const Home = '/Users/joey/';

describe("FinderView", () => {
  let desktop: TestDesktop;
  let finder: Window;

  beforeEach(() => {
    desktop = createDesktop();
    // Always started by the operating system
    desktop.manager.open('/Applications/Finder.app');

    finder = openView(desktop, Home, FinderView);
  });

  function files(): (string | null)[] {
    return screen.queryAllByRole("link").map(link => link.textContent);
  }

  function open(name: string): void {
    fireEvent.click(screen.getByRole("link", { name }));
  }

  function openFavorite(name: string): void {
    const favorites = screen.getAllByRole("listitem").map(item => item.querySelector("button"));
    const button = favorites.find(button => button?.textContent === name);

    if (button) { fireEvent.click(button); }
  }

  function getBreadcrumbs(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>(`.${styles.breadcrumb}`)];
  }

  // The buttons in the header only have an icon
  function getHeaderButton(icon: string): HTMLButtonElement {
    const button = document.querySelector(`.${styles[icon]}`)?.closest("button");
    if (!button) { throw new Error(`No button with the icon ${icon}`); }

    return button;
  }

  function breadcrumbs(): (string | null)[] {
    return getBreadcrumbs().map(button => button.textContent);
  }

  function getDirectory(path: string): FileSystemDirectory {
    const directory = unwrap(desktop.fileSystem.getDirectory(path));
    if (!directory) { throw new Error(`The directory ${path} is missing`); }

    return directory;
  }

  function currentPath(): string {
    return finder.title.replace(' - File Manager', '');
  }

  async function answerPrompt(value: string): Promise<void> {
    await act(async () => {
      if (finder.action?.action === 'prompt') { finder.action.resolve(value); }
    });
  }

  it("shows the directory", () => {
    expect(currentPath()).toBe(Home);
    expect(files()).toEqual(['Desktop', 'Documents', 'Trash', 'Projects']);
    expect(breadcrumbs()).toEqual(['/', 'Users', 'joey']);
    expect(screen.getByText("Favorites")).toBeDefined();
  });

  it("can still be used when it is opened with a directory that doesn't exist", () => {
    cleanup();
    finder = openView(desktop, '/Applications/Finder.app /missing/', FinderView);

    expect(files()).toEqual([]);
    expect(breadcrumbs()).toEqual([]);

    for (const icon of ['icon-prev', 'icon-next', 'icon-create-directory', 'icon-create-file']) {
      expect(getHeaderButton(icon).disabled).toBe(true);
    }

    openFavorite('Home');
    expect(currentPath()).toBe(Home);
    expect(getHeaderButton('icon-prev').disabled).toBe(true);

    openFavorite('Documents');
    fireEvent.click(getHeaderButton('icon-prev'));
    expect(currentPath()).toBe(Home);
  });

  describe("navigation", () => {
    it("opens directories in the same window", () => {
      const onWindowEvent = vi.fn();
      desktop.compositor.subscribe(onWindowEvent);

      open('Documents');

      expect(currentPath()).toBe(`${Home}Documents/`);
      expect(files()).toEqual(['libraries']);
      expect(breadcrumbs()).toEqual(['/', 'Users', 'joey', 'Documents']);
      expect(onWindowEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'update_window', windowId: finder.id }));
    });

    it("opens files with the matching application", () => {
      open('Documents');
      open('libraries');

      expect(currentPath()).toBe(`${Home}Documents/`);
      expect(desktop.windows().at(-1)).toMatchObject({ title: 'Notes', args: `${Home}Documents/libraries.txt` });
    });

    it("opens a parent directory with the breadcrumbs", () => {
      fireEvent.click(getBreadcrumbs()[1]);

      expect(currentPath()).toBe('/Users/');
      expect(files()).toEqual(['joey']);
      expect(breadcrumbs()).toEqual(['/', 'Users']);

      fireEvent.click(getHeaderButton('icon-prev'));
      expect(currentPath()).toBe(Home);
    });

    it.each([
      ['Applications', '/Applications/'],
      ['Home', Home],
      ['Desktop', `${Home}Desktop/`],
      ['Documents', `${Home}Documents/`]
    ])("opens the favorite %s", (name, path) => {
      openFavorite(name);

      expect(currentPath()).toBe(path);
    });

    it("stays in the same directory when a favorite no longer exists", () => {
      desktop.fileSystem.deleteNode(getDirectory(`${Home}Documents/`));
      openFavorite('Documents');

      expect(currentPath()).toBe(Home);
      expect(breadcrumbs()).toEqual(['/', 'Users', 'joey']);
    });

    it("can still navigate when its window has just been closed", () => {
      finder.application.compositor.close(finder.id);
      open('Documents');

      expect(files()).toEqual(['libraries']);
    });
  });

  describe("history", () => {
    it("can't be used before opening another directory", () => {
      expect(getHeaderButton('icon-prev').disabled).toBe(true);
      expect(getHeaderButton('icon-next').disabled).toBe(true);
    });

    it("goes to the previous and next directory", () => {
      open('Documents');
      openFavorite('Applications');

      fireEvent.click(getHeaderButton('icon-prev'));
      expect(currentPath()).toBe(`${Home}Documents/`);

      fireEvent.click(getHeaderButton('icon-prev'));
      expect(currentPath()).toBe(Home);
      expect(getHeaderButton('icon-prev').disabled).toBe(true);

      fireEvent.click(getHeaderButton('icon-next'));
      expect(currentPath()).toBe(`${Home}Documents/`);
    });

    it("drops the next directories after opening another one", () => {
      open('Documents');
      fireEvent.click(getHeaderButton('icon-prev'));
      open('Desktop');

      expect(getHeaderButton('icon-next').disabled).toBe(true);

      fireEvent.click(getHeaderButton('icon-prev'));
      fireEvent.click(getHeaderButton('icon-next'));
      expect(currentPath()).toBe(`${Home}Desktop/`);
    });

    it("keeps the next directories when the breadcrumb of the current directory is clicked", () => {
      open('Documents');
      fireEvent.click(getHeaderButton('icon-prev'));

      fireEvent.click(getBreadcrumbs()[2]);
      expect(currentPath()).toBe(Home);

      fireEvent.click(getHeaderButton('icon-next'));
      expect(currentPath()).toBe(`${Home}Documents/`);
    });

    it("keeps the next directories when the current directory is renamed", () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory(Home), 'temp', true, true);
      openFavorite('Home');
      open('temp');
      openFavorite('Desktop');
      fireEvent.click(getHeaderButton('icon-prev'));

      act(() => { desktop.fileSystem.renameNode(directory, 'renamed'); });
      expect(currentPath()).toBe(`${Home}renamed/`);

      fireEvent.click(getHeaderButton('icon-next'));
      expect(currentPath()).toBe(`${Home}Desktop/`);
    });

    it("can't go back to the directory that is already shown", () => {
      open('Documents');
      act(() => { desktop.fileSystem.deleteNode(getDirectory(`${Home}Documents/`)); });

      expect(currentPath()).toBe(Home);
      expect(getHeaderButton('icon-prev').disabled).toBe(true);
    });

    it("skips directories that have been deleted", () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory(Home), 'temp', true, true);
      openFavorite('Desktop');
      openFavorite('Home');
      open('temp');
      openFavorite('Documents');

      desktop.fileSystem.deleteNode(directory);
      fireEvent.click(getHeaderButton('icon-prev'));

      expect(currentPath()).toBe(Home);
    });
  });

  describe("creating files", () => {
    it("creates a directory", async () => {
      fireEvent.click(getHeaderButton('icon-create-directory'));
      expect(finder.action).toMatchObject({
        action: 'prompt',
        prompt: "Enter the name of the new directory",
        defaultValue: 'untitled folder'
      });

      await answerPrompt('projects');
      expect(getDirectory(`${Home}projects/`)).toMatchObject({ editable: true, editableContent: true });
    });

    it("creates a text file", async () => {
      fireEvent.click(getHeaderButton('icon-create-file'));
      expect(finder.action).toMatchObject({
        action: 'prompt',
        prompt: "Enter the name of the text file",
        defaultValue: 'untitled file'
      });

      await answerPrompt('todo');
      expect(desktop.fileSystem.getNode(`${Home}todo.txt`)).toMatchObject({ ok: true, value: { content: '', editable: true } });
    });

    it.each([
      ['directory', 'icon-create-directory', Home, 'Documents'],
      ['text file', 'icon-create-file', `${Home}Documents/`, 'libraries']
    ])("shows an alert when the name of the %s is already taken", async (_, icon, path, name) => {
      if (path !== Home) { openFavorite('Documents'); }
      const existing = files();

      fireEvent.click(getHeaderButton(icon));
      await answerPrompt(name);

      expect(finder.action).toMatchObject({
        action: 'alert',
        alert: "The given name is already taken. Please choose a different name"
      });
      expect(getDirectory(path).children.toArray().map(entry => entry.node.name)).toEqual(existing);
    });

    it("isn't possible in a read-only directory", () => {
      openFavorite('Applications');

      expect(getHeaderButton('icon-create-directory').disabled).toBe(true);
      expect(getHeaderButton('icon-create-file').disabled).toBe(true);
    });
  });
});
