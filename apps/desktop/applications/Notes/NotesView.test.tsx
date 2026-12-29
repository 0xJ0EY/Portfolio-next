// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemTextFile } from "@/apis/FileSystem/FileSystem";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import NotesView from "./NotesView";

const Documents = '/Users/joey/Documents/';

describe("NotesView", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
  });

  function getTextFile(path: string): FileSystemTextFile {
    const node = unwrap(desktop.fileSystem.getNode(path));
    if (node?.kind !== 'textfile') { throw new Error(`${path} is not a text file`); }

    return node;
  }

  function write(content: string): void {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: content } });
  }

  function save(): void {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  }

  async function answerPrompt(window: Window, value: string): Promise<void> {
    await act(async () => {
      if (window.action?.action === 'prompt') { window.action.resolve(value); }
    });
  }

  describe("with an existing file", () => {
    let window: Window;
    let file: FileSystemTextFile;

    beforeEach(() => {
      file = getTextFile(`${Documents}libraries.txt`);
      window = openView(desktop, `${Documents}libraries.txt`, NotesView);
    });

    it("shows the file", () => {
      expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe(file.content);
      expect(window.title).toBe(`${Documents}libraries.txt - Notes`);
    });

    it("only changes the file when it is saved", () => {
      const original = file.content;

      write('changed');
      expect(file.content).toBe(original);

      save();
      expect(file.content).toBe('changed');
    });

    it("lets others know when the file is saved", () => {
      const onFileEvent = vi.fn();
      desktop.fileSystem.subscribe(file, onFileEvent);

      write('changed');
      expect(onFileEvent).not.toHaveBeenCalled();

      save();
      expect(onFileEvent.mock.calls).toEqual([[{ kind: 'update' }]]);
    });

    it("updates the title when the file is renamed", () => {
      const onWindowEvent = vi.fn();
      desktop.compositor.subscribe(onWindowEvent);

      act(() => { desktop.fileSystem.renameNode(file, 'renamed'); });

      expect(window.title).toBe(`${Documents}renamed.txt - Notes`);
      expect(onWindowEvent).toHaveBeenCalledWith(expect.objectContaining({ event: 'update_window', windowId: window.id }));
    });

    it("stops following the file once it is no longer shown", () => {
      cleanup();
      desktop.fileSystem.renameNode(file, 'renamed');

      expect(window.title).toBe(`${Documents}libraries.txt - Notes`);
    });

    it("ignores a renamed file when its window has just been closed", () => {
      act(() => {
        window.application.compositor.close(window.id);
        desktop.fileSystem.renameNode(file, 'renamed');
      });

      expect(window.title).toBe(`${Documents}libraries.txt - Notes`);
    });
  });

  describe("without a file", () => {
    let window: Window;

    beforeEach(() => {
      window = openView(desktop, '/Applications/Notes.app', NotesView);
      expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe('');

      write('new content');
      save();
    });

    it("asks for a name and creates the file", async () => {
      expect(window.action).toMatchObject({
        action: 'prompt',
        prompt: "Enter the name of the new text file",
        defaultValue: 'untitled file'
      });
      await answerPrompt(window, 'todo');

      const file = getTextFile(`${Documents}todo.txt`);
      expect(file).toMatchObject({ content: 'new content', editable: true });
      expect(window.title).toBe(`${Documents}todo.txt - Notes`);

      // It shouldn't ask for the name again
      write('more content');
      save();
      expect(window.action).toBeNull();
      expect(file.content).toBe('more content');
    });

    it("shows an alert when the name is already taken", async () => {
      const { content } = getTextFile(`${Documents}libraries.txt`);
      await answerPrompt(window, 'libraries');

      expect(window.action).toMatchObject({
        action: 'alert',
        alert: "The given name is already taken. Please choose a different name"
      });
      expect(getTextFile(`${Documents}libraries.txt`).content).toBe(content);
    });

    it("doesn't create a file when the prompt is cancelled", async () => {
      await act(async () => { window.action?.reject('cancelled'); });

      expect(window.action).toBeNull();
      expect(desktop.fileSystem.getNode(`${Documents}untitled file.txt`).ok).toBe(false);
    });

    it("doesn't ask for a name when there is no directory to save it in", async () => {
      await act(async () => { window.action?.reject('cancelled'); });

      const directory = unwrap(desktop.fileSystem.getDirectory(Documents));
      if (directory) { desktop.fileSystem.deleteNode(directory); }

      // An error within an event handler doesn't reach the test, and would be reported as an uncaught error
      const onError = vi.fn((evt: ErrorEvent) => { evt.preventDefault(); });
      globalThis.addEventListener('error', onError);

      try {
        save();
        expect(window.action).toBeNull();
        expect(onError).not.toHaveBeenCalled();
      } finally {
        globalThis.removeEventListener('error', onError);
      }
    });

    it("updates the title when the created file is renamed", async () => {
      await answerPrompt(window, 'todo');
      act(() => { desktop.fileSystem.renameNode(getTextFile(`${Documents}todo.txt`), 'renamed'); });

      expect(window.title).toBe(`${Documents}renamed.txt - Notes`);
    });
  });
});
