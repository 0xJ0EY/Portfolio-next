// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemNode } from "@/apis/FileSystem/FileSystem";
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
  default: ({ directory, apis, onFileOpen }: FolderViewProps) => {
    const result = apis.fileSystem.getDirectory(directory);
    const nodes = result.ok ? result.value.children.toArray().map(entry => entry.node) : [];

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
    expect(getBreadcrumbs().map(button => button.textContent)).toEqual(['/', 'Users', 'joey']);
  });

  describe("navigation", () => {
    it("opens directories in the same window", () => {
      open('Documents');

      expect(currentPath()).toBe(`${Home}Documents/`);
      expect(files()).toEqual(['libraries']);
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
    });

    it("skips directories that have been deleted", () => {
      const home = unwrap(desktop.fileSystem.getDirectory(Home));
      if (!home) { throw new Error("The home directory is missing"); }

      const directory = desktop.fileSystem.addDirectory(home, 'temp', true, true);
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
      expect(finder.action).toMatchObject({ action: 'prompt', defaultValue: 'untitled folder' });

      await answerPrompt('projects');
      expect(desktop.fileSystem.getDirectory(`${Home}projects/`).ok).toBe(true);
    });

    it("creates a text file", async () => {
      fireEvent.click(getHeaderButton('icon-create-file'));
      expect(finder.action).toMatchObject({ action: 'prompt', defaultValue: 'untitled file' });

      await answerPrompt('todo');
      expect(desktop.fileSystem.getNode(`${Home}todo.txt`)).toMatchObject({ ok: true, value: { content: '' } });
    });

    it("shows an alert when the name is already taken", async () => {
      fireEvent.click(getHeaderButton('icon-create-directory'));
      await answerPrompt('Documents');

      expect(finder.action?.action).toBe('alert');
      expect(files()).toEqual(['Desktop', 'Documents', 'Trash', 'Projects']);
    });

    it("isn't possible in a read-only directory", () => {
      openFavorite('Applications');

      expect(getHeaderButton('icon-create-directory').disabled).toBe(true);
      expect(getHeaderButton('icon-create-file').disabled).toBe(true);
    });
  });
});
