// @vitest-environment jsdom
import { act, createEvent, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { unwrap } from "result";
import { FileSystemItemDragDrop } from "@/apis/DragAndDrop/DragAndDrop";
import { FileSystemDirectory, FileSystemDocument, FileSystemNode } from "@/apis/FileSystem/FileSystem";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { placeCaret, selectText } from "@/test/selection";
import { openView } from "@/test/view";
import EditTextView from "./EditTextView";

const Documents = '/Users/joey/Documents/';
const ImagePath = '/Users/joey/Trash/Cheems.png';

describe("EditTextView", () => {
  let desktop: TestDesktop;
  let window: Window;

  beforeEach(() => { desktop = createDesktop(); });

  function getDirectory(path: string): FileSystemDirectory {
    const directory = unwrap(desktop.fileSystem.getDirectory(path));
    if (!directory) { throw new Error(`${path} is not a directory`); }

    return directory;
  }

  function getDocument(path: string): FileSystemDocument {
    const document = unwrap(desktop.fileSystem.getDocument(path));
    if (!document) { throw new Error(`${path} is not a document`); }

    return document;
  }

  function openDocument(content: string): FileSystemDocument {
    const document = desktop.fileSystem.addDocument(getDirectory(Documents), 'letter', content, true);
    window = openView(desktop, `${Documents}letter.doc`, EditTextView);

    return document;
  }

  function getEditor(): HTMLElement {
    const editor = document.querySelector<HTMLElement>('[data-drop-point]');
    if (!editor) { throw new Error("The editor is not rendered"); }

    return editor;
  }

  function getButton(name: string): HTMLElement {
    return screen.getByRole("button", { name });
  }

  function press(name: string): void {
    fireEvent.click(getButton(name));
  }

  function isActive(name: string): boolean {
    return getButton(name).getAttribute('aria-pressed') === 'true';
  }

  function shortcut(key: string, options: { shiftKey?: boolean } = {}): void {
    fireEvent.keyDown(getEditor(), { key, ctrlKey: true, ...options });
  }

  // jsdom doesn't edit the content itself, so do the same as a browser would when the event isn't handled by the editor
  function type(text: string): void {
    const beforeInput = new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true });
    if (!fireEvent(getEditor(), beforeInput)) { return; }

    const range = document.getSelection()?.getRangeAt(0);
    if (!range) { throw new Error("There is no caret to type at"); }

    range.insertNode(document.createTextNode(text));
    range.collapse(false);

    fireEvent(getEditor(), new InputEvent('input', { inputType: 'insertText', data: text, bubbles: true }));
  }

  function paste(content: { text?: string, html?: string }): void {
    const data: Record<string, string> = { 'text/plain': content.text ?? '', 'text/html': content.html ?? '' };
    fireEvent.paste(getEditor(), { clipboardData: { getData: (type: string) => data[type] ?? '' } });
  }

  function copy(action: 'copy' | 'cut'): Record<string, string> {
    const data: Record<string, string> = {};
    const clipboardData = { setData: (type: string, value: string) => { data[type] = value; } };

    fireEvent(getEditor(), createEvent[action](getEditor(), { clipboardData }));

    return data;
  }

  async function answerPrompt(value: string): Promise<void> {
    await act(async () => {
      if (window.action?.action !== 'prompt') { throw new Error("There is no prompt to answer"); }
      window.action.resolve(value);
    });
  }

  // The content as it would be stored in the file
  function save(): string {
    press('Save');
    return getDocument(`${Documents}letter.doc`).content;
  }

  describe("files", () => {
    it("shows the document", () => {
      openDocument('<h1>one</h1><p>two</p>');

      expect(getEditor().innerHTML).toBe('<h1>one</h1><p>two</p>');
      expect(window.title).toBe(`${Documents}letter.doc - EditText`);
    });

    it("only changes the document when it is saved", () => {
      const file = openDocument('<p>one</p>');

      placeCaret(getEditor(), 'one', 'after');
      type(' two');
      expect(file.content).toBe('<p>one</p>');

      press('Save');
      expect(file.content).toBe('<p>one two</p>');
    });

    it("saves with a shortcut", () => {
      const file = openDocument('<p>one</p>');

      placeCaret(getEditor(), 'one', 'after');
      type(' two');
      shortcut('s');

      expect(file.content).toBe('<p>one two</p>');
    });

    it("updates the title when the document is renamed", () => {
      const file = openDocument('<p>one</p>');
      act(() => { desktop.fileSystem.renameNode(file, 'renamed'); });

      expect(window.title).toBe(`${Documents}renamed.doc - EditText`);
    });

    it("restores a deleted document when it is saved", () => {
      const file = openDocument('<p>one</p>');
      act(() => { desktop.fileSystem.deleteNode(file); });
      expect(desktop.fileSystem.getDocument(`${Documents}letter.doc`).ok).toBe(false);

      press('Save');
      expect(getDocument(`${Documents}letter.doc`)).toBe(file);
    });
  });

  describe("without a file", () => {
    beforeEach(() => {
      window = openView(desktop, '/Applications/EditText.app', EditTextView);

      paste({ text: 'one' });
      press('Save');
    });

    it("asks for a name and creates the document", async () => {
      expect(window.action).toMatchObject({ action: 'prompt', defaultValue: 'untitled file' });
      await answerPrompt('todo');

      const file = getDocument(`${Documents}todo.doc`);
      expect(file.content).toContain('one');
      expect(window.title).toBe(`${Documents}todo.doc - EditText`);

      // It shouldn't ask for the name again
      press('Save');
      expect(window.action).toBeNull();
    });

    it("shows an alert when the name is already taken", async () => {
      const file = desktop.fileSystem.addDocument(getDirectory(Documents), 'taken', '<p>original</p>', true);
      await answerPrompt('taken');

      expect(window.action?.action).toBe('alert');
      expect(getDocument(`${Documents}taken.doc`)).toBe(file);
      expect(file.content).toBe('<p>original</p>');
    });

    it("doesn't create a document when the prompt is cancelled", async () => {
      await act(async () => { window.action?.reject('cancelled'); });

      expect(window.action).toBeNull();
      expect(desktop.fileSystem.getDocument(`${Documents}untitled file.doc`).ok).toBe(false);
    });
  });

  describe("formatting", () => {
    beforeEach(() => { openDocument('<p>one two</p><p>three</p>'); });

    it.each([
      ['Bold', '<p>one <b>two</b></p><p>three</p>'],
      ['Italic', '<p>one <i>two</i></p><p>three</p>'],
      ['Underline', '<p>one <u>two</u></p><p>three</p>'],
      ['Heading 1', '<h1>one two</h1><p>three</p>'],
      ['Heading 2', '<h2>one two</h2><p>three</p>'],
      ['Heading 3', '<h3>one two</h3><p>three</p>'],
      ['Bulleted list', '<ul><li>one two</li></ul><p>three</p>'],
      ['Numbered list', '<ol><li>one two</li></ol><p>three</p>']
    ])("applies and shows the format '%s'", (name, expected) => {
      selectText(getEditor(), 'two');
      expect(isActive(name)).toBe(false);

      press(name);

      expect(isActive(name)).toBe(true);
      expect(save()).toBe(expected);
    });

    it("updates the toolbar when the caret moves", () => {
      selectText(getEditor(), 'two');
      press('Bold');

      placeCaret(getEditor(), 'three', 'after');
      fireEvent(document, new Event('selectionchange'));
      expect(isActive('Bold')).toBe(false);

      placeCaret(getEditor(), 'tw', 'after');
      fireEvent(document, new Event('selectionchange'));
      expect(isActive('Bold')).toBe(true);
    });

    it("uses the format for the text that is typed next", () => {
      placeCaret(getEditor(), 'three', 'after');
      press('Bold');
      expect(isActive('Bold')).toBe(true);

      type('four');
      expect(save()).toBe('<p>one two</p><p>three<b>four</b></p>');
    });

    it("uses the formatting shortcuts of the browser", () => {
      selectText(getEditor(), 'two');
      fireEvent(getEditor(), new InputEvent('beforeinput', { inputType: 'formatBold', bubbles: true, cancelable: true }));

      expect(save()).toBe('<p>one <b>two</b></p><p>three</p>');
    });

    it("adds a horizontal line, that can be removed with backspace", () => {
      placeCaret(getEditor(), 'three', 'before');
      press('Horizontal line');
      expect(save()).toBe('<p>one two</p><hr><p>three</p>');

      placeCaret(getEditor(), 'three', 'before');
      fireEvent.keyDown(getEditor(), { key: 'Backspace' });
      expect(save()).toBe('<p>one two</p><p>three</p>');
    });
  });

  describe("undo and redo", () => {
    beforeEach(() => {
      openDocument('<p>one</p>');
      selectText(getEditor(), 'one');
      press('Bold');
      press('Italic');
    });

    it("goes back and forth between the changes", () => {
      const changed = getEditor().innerHTML;

      shortcut('z');
      expect(getEditor().innerHTML).toBe('<p><b>one</b></p>');

      shortcut('z');
      expect(getEditor().innerHTML).toBe('<p>one</p>');

      shortcut('y');
      expect(getEditor().innerHTML).toBe('<p><b>one</b></p>');

      shortcut('z', { shiftKey: true });
      expect(getEditor().innerHTML).toBe(changed);
    });

    it("restores the selection", () => {
      shortcut('z');
      expect(document.getSelection()?.toString()).toBe('one');
    });
  });

  describe("links", () => {
    it("adds a link to the selected text", async () => {
      openDocument('<p>one two</p>');
      selectText(getEditor(), 'two');
      press('Link');

      expect(window.action).toMatchObject({ action: 'prompt', defaultValue: 'https://' });
      await answerPrompt('https://example.com');

      expect(save()).toBe('<p>one <a href="https://example.com">two</a></p>');
    });

    it("removes the link when the address is empty", async () => {
      openDocument('<p>one <a href="https://example.com">two</a></p>');
      selectText(getEditor(), 'two');
      press('Link');

      expect(window.action).toMatchObject({ action: 'prompt', defaultValue: 'https://example.com' });
      await answerPrompt('');

      expect(save()).toBe('<p>one two</p>');
    });

    it("doesn't allow unsafe links", async () => {
      openDocument('<p>one</p>');
      selectText(getEditor(), 'one');
      press('Link');
      await answerPrompt('javascript:alert(1)');

      expect(window.action?.action).toBe('alert');
      expect(save()).toBe('<p>one</p>');
    });

    it("shows an alert without selected text", () => {
      openDocument('<p>one</p>');
      placeCaret(getEditor(), 'one', 'after');
      press('Link');

      expect(window.action?.action).toBe('alert');
    });
  });

  it("keeps links and combined formats when copying a part of the text", () => {
    openDocument('<p><a href="https://example.com"><i>one two</i></a> three</p>');
    selectText(getEditor(), 'two');
    const data = copy('copy');

    placeCaret(getEditor(), 'three', 'after');
    paste({ text: data['text/plain'], html: data['text/html'] });

    const links = getEditor().querySelectorAll('a[href="https://example.com"]');
    expect([...links].map(link => link.textContent)).toEqual(['one two', 'two']);
    expect(getEditor().querySelectorAll('i')).toHaveLength(2);
  });

  describe("cutting from a list", () => {
    beforeEach(() => { openDocument('<ul><li>one</li><li>two</li><li>three</li></ul>'); });

    it("continues in a single item after cutting multiple items", () => {
      selectText(getEditor(), 'one', 'two');
      expect(copy('cut')['text/html']).toContain('<ul><li>one</li><li>two</li></ul>');
      expect(save()).toBe('<ul><li><br></li><li>three</li></ul>');

      type('four');
      expect(getEditor().querySelectorAll('li')).toHaveLength(2);
      expect(getEditor().querySelector('li')?.textContent).toBe('four');
    });

    it("can be undone", () => {
      selectText(getEditor(), 'one', 'two');
      copy('cut');
      shortcut('z');

      expect(save()).toBe('<ul><li>one</li><li>two</li><li>three</li></ul>');
    });
  });

  describe("copying from a list", () => {
    function copyAndPaste(first: string, last: string): string {
      selectText(getEditor(), first, last);
      const data = copy('copy');

      placeCaret(getEditor(), 'end', 'after');
      paste({ text: data['text/plain'], html: data['text/html'] });

      return save();
    }

    it.each(['ul', 'ol'])("keeps the list when multiple items of a %s are copied", (tag) => {
      const list = `<${tag}><li>one</li><li>two <b>three</b></li></${tag}>`;
      openDocument(`${list}<p>end</p>`);

      expect(copyAndPaste('one', 'three')).toBe(`${list}<p>end</p>${list}`);
    });

    it("only copies the items that are selected", () => {
      openDocument('<ul><li>one</li><li>two</li><li>three</li></ul><p>end</p>');

      expect(copyAndPaste('ne', 'tw')).toBe('<ul><li>one</li><li>two</li><li>three</li></ul><p>end</p><ul><li>ne</li><li>tw</li></ul>');
    });

    it("copies the text within a single item without the list", () => {
      openDocument('<ul><li>one two</li></ul><p>end</p>');

      expect(copyAndPaste('two', 'two')).toBe('<ul><li>one two</li></ul><p>endtwo</p>');
    });
  });

  describe("images", () => {
    const figure = `<figure><img data-path="${ImagePath}"></figure>`;

    beforeEach(() => {
      openDocument('<p>one two</p>');
      placeCaret(getEditor(), 'one', 'after');
    });

    async function insertImage(path: string): Promise<void> {
      press('Insert file');
      await answerPrompt(path);
    }

    function getFigure(): HTMLElement {
      const element = getEditor().querySelector('figure');
      if (!element) { throw new Error("There is no figure"); }

      return element;
    }

    function drop(...items: FileSystemNode[]): void {
      const nodes = items.map(item => ({ item, position: { x: 0, y: 0 }, offset: { x: 0, y: 0 } }));
      fireEvent(getEditor(), new CustomEvent(FileSystemItemDragDrop, { detail: { nodes } }));
    }

    it.each([ImagePath, '~/Trash/Cheems.png', '../Trash/Cheems.png'])("inserts the image %s at the caret", async (path) => {
      await insertImage(path);

      expect(getEditor().querySelector('img')?.getAttribute('src')).toBe('/images/temp.png');
      expect(save()).toBe(`<p>one</p>${figure}<p>two</p>`);
    });

    it.each(['/unknown.png', `${Documents}libraries.txt`])("shows an alert when inserting %s", async (path) => {
      await insertImage(path);

      expect(window.action?.action).toBe('alert');
      expect(save()).toBe('<p>one two</p>');
    });

    it("writes a caption, and continues below it with enter", async () => {
      await insertImage(ImagePath);

      type('caption');
      fireEvent.keyDown(getEditor(), { key: 'Enter' });
      type('three');

      const captioned = `<figure><img data-path="${ImagePath}"><figcaption>caption</figcaption></figure>`;
      expect(save()).toMatch(new RegExp(`^<p>one</p>${captioned}<p>three(<br>)?</p><p>two</p>$`));
    });

    it("removes the selected image", async () => {
      await insertImage(ImagePath);

      const image = getFigure().querySelector('img');
      if (!image) { throw new Error("There is no image"); }

      fireEvent.mouseDown(image);
      fireEvent.mouseUp(image);
      expect(getFigure().hasAttribute('data-selected')).toBe(true);

      fireEvent.keyDown(getEditor(), { key: 'Delete' });
      expect(save()).toBe('<p>one</p><p>two</p>');
    });

    describe("dropping files", () => {
      // jsdom doesn't have a layout, so it can't look up what is at the position of the mouse
      beforeEach(() => { Object.assign(document, { elementsFromPoint: () => [] }); });
      afterEach(() => { Reflect.deleteProperty(document, 'elementsFromPoint'); });

      it("adds the images", () => {
        const image = unwrap(desktop.fileSystem.getNode(ImagePath));
        if (!image) { throw new Error("The image does not exist"); }

        drop(image);
        expect(save()).toBe(`<p>one two</p>${figure}<p><br></p>`);
      });

      it("shows an alert for other files", () => {
        drop(getDirectory(Documents));

        expect(window.action?.action).toBe('alert');
        expect(save()).toBe('<p>one two</p>');
      });
    });
  });

  describe("clipboard", () => {
    beforeEach(() => { openDocument('<p>one <b>two</b></p><p>three</p>'); });

    it("copies the selection with and without the format", () => {
      selectText(getEditor(), 'one', 'three');
      const data = copy('copy');

      expect(data['text/plain']).toBe('one two\nthree');
      expect(data['text/html']).toContain('<p>one <b>two</b></p><p>three</p>');
      expect(save()).toBe('<p>one <b>two</b></p><p>three</p>');
    });

    it("removes the selection when it is cut", () => {
      selectText(getEditor(), 'three');

      expect(copy('cut')['text/plain']).toBe('three');
      expect(save()).toBe('<p>one <b>two</b></p><p><br></p>');
    });

    it("keeps the format of content that is copied from the editor", () => {
      selectText(getEditor(), 'one', 'two');
      const data = copy('copy');

      placeCaret(getEditor(), 'three', 'after');
      paste({ text: data['text/plain'], html: data['text/html'] });

      expect(save()).toBe('<p>one <b>two</b></p><p>threeone <b>two</b></p>');
    });

    it("keeps the format when only formatted text is copied", () => {
      selectText(getEditor(), 'two');
      const data = copy('copy');

      placeCaret(getEditor(), 'three', 'after');
      paste({ text: data['text/plain'], html: data['text/html'] });

      expect(save()).toBe('<p>one <b>two</b></p><p>three<b>two</b></p>');
    });

    it("doesn't nest the format when it is pasted in text with the same format", () => {
      selectText(getEditor(), 'two');
      const data = copy('copy');

      placeCaret(getEditor(), 'tw', 'after');
      paste({ text: data['text/plain'], html: data['text/html'] });

      expect(save()).toBe('<p>one <b>twtwoo</b></p><p>three</p>');
    });

    it("only uses the text of content from somewhere else", () => {
      placeCaret(getEditor(), 'three', 'after');
      paste({ text: 'four', html: '<h1 style="color: red">four</h1>' });

      expect(save()).toBe('<p>one <b>two</b></p><p>threefour</p>');
    });

    it("keeps the space at the start of the pasted text", () => {
      placeCaret(getEditor(), 'three', 'after');
      paste({ text: ' four' });

      expect(getEditor().textContent).toBe('one twothree four');
    });

    it("pastes every line as a paragraph", () => {
      placeCaret(getEditor(), 'thr', 'after');
      paste({ text: '1\n<2>\n3' });

      expect(save()).toBe('<p>one <b>two</b></p><p>thr1</p><p>&lt;2&gt;</p><p>3ee</p>');
    });

    it("replaces the selection", () => {
      selectText(getEditor(), 'three');
      paste({ text: 'four' });

      expect(getEditor().textContent).toBe('one twofour');
    });

    it("replaces a selection in multiple paragraphs", () => {
      selectText(getEditor(), 'wo', 'th');
      paste({ text: 'four' });

      expect(save()).toBe('<p>one <b>tfour</b>ree</p>');
    });

    it("pastes multiple lines over a selection in multiple paragraphs", () => {
      selectText(getEditor(), 'ne', 'th');
      paste({ text: '1\n2' });

      expect(save()).toBe('<p>o1</p><p>2ree</p>');
    });

    it("continues at the start of the selection after cutting multiple paragraphs", () => {
      selectText(getEditor(), 'ne', 'th');
      copy('cut');
      type('four');

      expect(save()).toBe('<p>ofourree</p>');
    });
  });
});
