// @vitest-environment jsdom
import { act, createEvent, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemItemDragDrop } from "@/apis/DragAndDrop/DragAndDrop";
import { FileSystemDirectory, FileSystemDocument } from "@/apis/FileSystem/FileSystem";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { placeCaret, selectText } from "@/test/selection";
import { openView } from "@/test/view";
import EditTextView from "./EditTextView";

const Documents = '/Users/joey/Documents/';
const ImagePath = '/Users/joey/Trash/Cheems.png';
const Figure = `<figure><img data-path="${ImagePath}"></figure>`;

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

  // Returns whether the editor handled the key itself, instead of leaving it to the browser
  function pressKey(key: string, options: { ctrlKey?: boolean, shiftKey?: boolean } = {}): boolean {
    return !fireEvent.keyDown(getEditor(), { key, ...options });
  }

  function shortcut(key: string, options: { shiftKey?: boolean } = {}): boolean {
    return pressKey(key, { ctrlKey: true, ...options });
  }

  // A command from the browser itself, like the ones in its menu
  function command(inputType: string): boolean {
    return !fireEvent(getEditor(), new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }));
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

  function paste(content: { text?: string, html?: string }): boolean {
    const data: Record<string, string> = { 'text/plain': content.text ?? '', 'text/html': content.html ?? '' };
    return !fireEvent.paste(getEditor(), { clipboardData: { getData: (type: string) => data[type] ?? '' } });
  }

  // Content that has been copied from the editor
  function pasteRich(html: string): void {
    paste({ html: `<div data-edittext-clipboard>${html}</div>` });
  }

  function copy(action: 'copy' | 'cut'): Record<string, string> {
    const data: Record<string, string> = {};
    const clipboardData = { setData: (type: string, value: string) => { data[type] = value; } };

    const isHandled = !fireEvent(getEditor(), createEvent[action](getEditor(), { clipboardData }));
    // Otherwise the browser would replace the data, or do nothing when the editor didn't provide any
    expect(isHandled).toBe(Object.keys(data).length > 0);

    return data;
  }

  // Copies the selection, and pastes it after the given text
  function copyTo(text: string): void {
    const data = copy('copy');

    placeCaret(getEditor(), text, 'after');
    paste({ text: data['text/plain'], html: data['text/html'] });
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

  // The stored content, with the position of the caret marked with |
  function saveWithCaret(): string {
    document.getSelection()?.getRangeAt(0).insertNode(document.createTextNode('|'));
    return save();
  }

  function find(selector: string): HTMLElement {
    const element = getEditor().querySelector<HTMLElement>(selector);
    if (!element) { throw new Error(`There is no ${selector}`); }

    return element;
  }

  function clickOn(selector: string): void {
    fireEvent.mouseDown(find(selector));
    fireEvent.mouseUp(find(selector));
  }

  function isSelected(selector: string): boolean {
    return find(selector).hasAttribute('data-selected');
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

      expect(shortcut('s')).toBe(true);
      expect(getButton('Save').classList).toContain('pressed');
      expect(file.content).toBe('<p>one two</p>');
    });

    it("lets others know that the document is saved", () => {
      const onEvent = vi.fn();
      desktop.fileSystem.subscribe(openDocument('<p>one</p>'), onEvent);

      press('Save');
      expect(onEvent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'update' }));
    });

    it("has room to type in an empty document", () => {
      openDocument(' ');
      expect(getEditor().innerHTML).toBe('<p><br></p>');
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
      expect(window.title).toBe('EditText');
      expect(window.action).toMatchObject({ action: 'prompt', prompt: "Enter the name of the new document", defaultValue: 'untitled file' });
      await answerPrompt('todo');

      const file = getDocument(`${Documents}todo.doc`);
      expect(file).toMatchObject({ content: expect.stringContaining('one'), editable: true });
      expect(window.title).toBe(`${Documents}todo.doc - EditText`);

      // It shouldn't ask for the name again
      press('Save');
      expect(window.action).toBeNull();
    });

    it("shows an alert when the name is already taken", async () => {
      const file = desktop.fileSystem.addDocument(getDirectory(Documents), 'taken', '<p>original</p>', true);
      await answerPrompt('taken');

      expect(window.action).toMatchObject({ action: 'alert', alert: "The given name is already taken. Please choose a different name" });
      expect(getDocument(`${Documents}taken.doc`)).toBe(file);
      expect(file.content).toBe('<p>original</p>');
    });
  });

  describe("formatting", () => {
    beforeEach(() => { openDocument('<p>one two</p><p>three</p>'); });

    function activeButtons(): (string | null)[] {
      return screen.getAllByRole("button", { pressed: true }).map(button => button.getAttribute('aria-label'));
    }

    it.each([
      ['Bold', ['Paragraph', 'Bold'], '<p>one <b>two</b></p><p>three</p>'],
      ['Italic', ['Paragraph', 'Italic'], '<p>one <i>two</i></p><p>three</p>'],
      ['Underline', ['Paragraph', 'Underline'], '<p>one <u>two</u></p><p>three</p>'],
      ['Heading 1', ['Heading 1'], '<h1>one two</h1><p>three</p>'],
      ['Heading 2', ['Heading 2'], '<h2>one two</h2><p>three</p>'],
      ['Heading 3', ['Heading 3'], '<h3>one two</h3><p>three</p>'],
      ['Bulleted list', ['Bulleted list'], '<ul><li>one two</li></ul><p>three</p>'],
      ['Numbered list', ['Numbered list'], '<ol><li>one two</li></ol><p>three</p>']
    ])("applies and shows the format '%s'", (name, active, expected) => {
      selectText(getEditor(), 'two');
      expect(activeButtons()).toEqual(['Paragraph']);

      press(name);

      expect(activeButtons()).toEqual(active);
      expect(save()).toBe(expected);
    });

    it("changes a heading back to a paragraph", () => {
      placeCaret(getEditor(), 'two', 'after');
      press('Heading 1');
      press('Paragraph');

      expect(save()).toBe('<p>one two</p><p>three</p>');
    });

    it("keeps the selection when a button is clicked", () => {
      expect(fireEvent.mouseDown(getButton('Bold'))).toBe(false);
    });

    it.each([
      ['formatBold', '<p>one <b>two</b></p><p>three</p>'],
      ['formatItalic', '<p>one <i>two</i></p><p>three</p>'],
      ['formatUnderline', '<p>one <u>two</u></p><p>three</p>'],
      // Not supported, so it shouldn't be left to the browser either
      ['formatIndent', '<p>one two</p><p>three</p>']
    ])("handles the command %s of the browser", (inputType, expected) => {
      selectText(getEditor(), 'two');

      expect(command(inputType)).toBe(true);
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
      expect(isActive('Bold')).toBe(true);

      type('five');
      expect(save()).toBe('<p>one two</p><p>three<b>fourfive</b></p>');
    });

    it("can combine and disable formats for the text that is typed next", () => {
      selectText(getEditor(), 'two');
      press('Bold');

      placeCaret(getEditor(), 'tw', 'after');
      press('Bold');
      press('Italic');
      type(' ');

      expect(isActive('Bold')).toBe(false);
      expect(isActive('Italic')).toBe(true);
      expect(saveWithCaret()).toBe('<p>one <b>tw</b><i>&nbsp;|</i><b>o</b></p><p>three</p>');
    });

    it.each([['one', 'after'], ['three', 'before']] as const)("forgets the format when the caret is moved to %s", (text, position) => {
      placeCaret(getEditor(), 'three', 'after');
      press('Bold');

      placeCaret(getEditor(), text, position);
      type('four');

      expect(getEditor().querySelector('b')).toBeNull();
    });

    it("adds a horizontal line, that can be removed with backspace", () => {
      placeCaret(getEditor(), 'three', 'before');
      press('Horizontal line');
      expect(save()).toBe('<p>one two</p><hr><p>three</p>');

      placeCaret(getEditor(), 'three', 'before');
      expect(pressKey('Backspace')).toBe(true);
      expect(save()).toBe('<p>one two</p><p>three</p>');
    });
  });

  // Browsers can place the caret right before and after a line, where there is nothing to edit
  describe("caret around a horizontal line", () => {
    // jsdom can't move the caret, so move it to the closest text in the given direction
    function modify(this: Selection, _: string, direction: string): void {
      const range = this.getRangeAt(0);
      const walker = document.createTreeWalker(getEditor(), NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      while (walker.nextNode()) { texts.push(walker.currentNode as Text); }

      if (direction === 'backward') {
        const previous = texts.filter(text => range.comparePoint(text, 0) < 0).at(-1);
        if (previous) { this.collapse(previous, previous.length); }
      } else {
        const next = texts.find(text => range.comparePoint(text, 0) > 0);
        if (next) { this.collapse(next, 0); }
      }
    }

    beforeEach(() => { Object.assign(Selection.prototype, { modify }); });
    afterEach(() => { Reflect.deleteProperty(Selection.prototype, 'modify'); });

    // The offset is the number of blocks before the caret
    function moveCaretTo(offset: number): void {
      document.getSelection()?.collapse(getEditor(), offset);
      fireEvent(document, new Event('selectionchange'));
    }

    const between = '<p>one</p><hr><p>two</p>';

    it.each([
      ["back to the text before it", between, null, 1, '<p>one|</p><hr><p>two</p>'],
      ["to the text after it", between, null, 2, '<p>one</p><hr><p>|two</p>'],
      ["over it with the arrow down", between, 'ArrowDown', 1, '<p>one</p><hr><p>|two</p>'],
      ["over it with the arrow right", between, 'ArrowRight', 1, '<p>one</p><hr><p>|two</p>'],
      ["over it with the arrow up", between, 'ArrowUp', 2, '<p>one|</p><hr><p>two</p>'],
      ["over it with the arrow left", between, 'ArrowLeft', 2, '<p>one|</p><hr><p>two</p>'],
      ["to a new paragraph at the start", '<hr><p>one</p>', 'ArrowUp', 0, '<p>|<br></p><hr><p>one</p>'],
      ["to a new paragraph at the end", '<p>one</p><hr>', 'ArrowDown', 2, '<p>one</p><hr><p>|<br></p>'],
      ["to the only text when it is at the start", '<hr><p>one</p>', null, 0, '<hr><p>|one</p>']
    ])("moves %s", (_, content, key, offset, expected) => {
      openDocument(content);
      if (key) { pressKey(key); }
      moveCaretTo(offset);

      expect(saveWithCaret()).toBe(expected);
    });

    it("waits until the mouse is released, to not break the selection", () => {
      openDocument(between);

      fireEvent.mouseDown(getEditor());
      moveCaretTo(1);
      expect(document.getSelection()?.anchorNode).toBe(getEditor());

      fireEvent.mouseUp(getEditor());
      expect(document.getSelection()?.anchorNode).toBe(find('p').firstChild);

      moveCaretTo(2);
      expect(saveWithCaret()).toBe('<p>one</p><hr><p>|two</p>');
    });

    it("can select and remove the line", () => {
      openDocument(between);

      clickOn('hr');
      moveCaretTo(1);
      expect(isSelected('hr')).toBe(true);
      expect(isActive('Horizontal line')).toBe(true);

      expect(pressKey('Delete')).toBe(true);
      expect(saveWithCaret()).toBe('<p>one</p><p>|two</p>');
    });
  });

  describe("history", () => {
    const content = `<p>one</p><hr><p>two</p>${Figure}<p>three</p>`;

    function edit(inputType: string, change: (text: Text) => void): void {
      change(find('p').firstChild as Text);
      fireEvent(getEditor(), new InputEvent('input', { inputType, bubbles: true }));
    }

    beforeEach(() => { openDocument(content); });

    it.each([
      ["typing", () => { placeCaret(getEditor(), 'one', 'after'); type('four'); }],
      ["pasting", () => { placeCaret(getEditor(), 'one', 'after'); paste({ text: 'four' }); }],
      ["cutting", () => { selectText(getEditor(), 'one'); copy('cut'); }],
      ["adding a horizontal line", () => { placeCaret(getEditor(), 'three', 'after'); press('Horizontal line'); }],
      ["removing a horizontal line", () => { placeCaret(getEditor(), 'two', 'before'); pressKey('Backspace'); }],
      ["removing an image", () => { clickOn('img'); pressKey('Delete'); }],
      ["continuing below a caption", () => { find('figcaption').focus(); document.getSelection()?.collapse(find('figcaption'), 0); pressKey('Enter'); }],
      ["pasting in a caption", () => { document.getSelection()?.collapse(find('figcaption'), 0); paste({ text: 'four' }); }]
    ])("can undo and redo %s", (_, action) => {
      action();
      const changed = save();
      expect(changed).not.toBe(content);

      expect(shortcut('z')).toBe(true);
      expect(save()).toBe(content);

      expect(shortcut('y')).toBe(true);
      expect(save()).toBe(changed);
    });

    it("can undo and redo with the commands of the browser", () => {
      placeCaret(getEditor(), 'one', 'after');
      type('four');

      expect(command('historyUndo')).toBe(true);
      expect(save()).toBe(content);

      expect(command('historyRedo')).toBe(true);
      expect(save()).toBe(content.replace('one', 'onefour'));
    });

    it("combines typing and deleting into separate changes", () => {
      edit('insertText', text => { text.data = 'one t'; });
      edit('insertText', text => { text.data = 'one two'; });
      edit('deleteContentBackward', text => { text.data = 'one tw'; });
      edit('deleteContentForward', text => { text.data = 'ne tw'; });
      edit('insertParagraph', text => { text.data = 'ne'; });
      edit('insertParagraph', text => { text.data = 'n'; });

      const undone = ['ne', 'ne tw', 'one two', 'one'].map(() => { shortcut('z'); return find('p').textContent; });
      expect(undone).toEqual(['ne', 'ne tw', 'one two', 'one']);
    });

    it("only adds the result of composing a character", () => {
      find('p').textContent = 'onen';
      fireEvent(getEditor(), new InputEvent('input', { inputType: 'insertCompositionText', isComposing: true, bubbles: true }));

      find('p').textContent = 'oneに';
      fireEvent.compositionEnd(getEditor());

      shortcut('z');
      expect(find('p').textContent).toBe('one');
    });

    it.each([
      ["typing", () => fireEvent(getEditor(), new InputEvent('input', { inputType: 'insertText', bubbles: true }))],
      ["composing", () => fireEvent.compositionEnd(getEditor())]
    ])("places text that the browser left outside of a paragraph in one after %s", (_, finish) => {
      getEditor().textContent = 'four';
      finish();

      expect(getEditor().innerHTML).toBe('<p>four</p>');
    });
  });

  it("goes back and forth between the changes", () => {
    openDocument('<p>one</p>');
    selectText(getEditor(), 'one');
    press('Bold');
    press('Heading 1');

    shortcut('z');
    expect(getEditor().innerHTML).toBe('<p><b>one</b></p>');
    expect(document.getSelection()?.toString()).toBe('one');

    shortcut('z');
    expect(getEditor().innerHTML).toBe('<p>one</p>');

    shortcut('y');
    expect(getEditor().innerHTML).toBe('<p><b>one</b></p>');

    shortcut('z', { shiftKey: true });
    expect(getEditor().innerHTML).toBe('<h1><b>one</b></h1>');
  });

  describe("links", () => {
    it("adds a link to the selected text", async () => {
      openDocument('<p>one two</p>');
      selectText(getEditor(), 'two');
      press('Link');

      expect(window.action).toMatchObject({
        action: 'prompt',
        prompt: "Enter the address of the link (leave empty to remove the link)",
        defaultValue: 'https://'
      });

      // The input of the prompt takes over the selection
      document.getSelection()?.removeAllRanges();
      await answerPrompt(' https://example.com ');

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

      expect(window.action).toMatchObject({ action: 'alert', alert: "Only links starting with http://, https:// or mailto: are allowed" });
      expect(save()).toBe('<p>one</p>');
    });

    it("restores the selection when the prompt is cancelled", async () => {
      openDocument('<p>one two</p>');
      selectText(getEditor(), 'two');
      press('Link');

      document.getSelection()?.removeAllRanges();
      await act(async () => { window.action?.reject('cancelled'); });

      expect(document.getSelection()?.toString()).toBe('two');
    });

    it("asks to select text first", () => {
      openDocument('<p>one</p>');
      placeCaret(getEditor(), 'one', 'after');
      press('Link');

      expect(window.action).toMatchObject({ action: 'alert', alert: "Select the text you want to turn into a link first" });
    });
  });

  describe("images", () => {
    const captioned = Figure.replace('</figure>', '<figcaption>caption</figcaption></figure>');

    async function insertImage(path: string): Promise<void> {
      press('Insert file');
      await answerPrompt(path);
    }

    it.each(['~/Trash/Cheems.png', ' ../Trash/Cheems.png ', ImagePath])("inserts the image '%s' at the caret", async (path) => {
      openDocument('<p>one two</p>');
      placeCaret(getEditor(), 'one', 'after');
      await insertImage(path);

      expect(find('img').getAttribute('src')).toBe('/images/temp.png');
      expect(save()).toBe(`<p>one</p>${Figure}<p>two</p>`);

      shortcut('z');
      expect(save()).toBe('<p>one two</p>');
    });

    it.each([
      ["before the text", '<p>one</p>', () => placeCaret(getEditor(), 'one', 'before'), `${Figure}<p>one</p>`],
      ["after the text", '<h1>one</h1>', () => placeCaret(getEditor(), 'one', 'after'), `<h1>one</h1>${Figure}<p><br></p>`],
      ["instead of the selection", '<p>one two</p>', () => selectText(getEditor(), 'ne t'), `<p>o</p>${Figure}<p>wo</p>`],
      ["instead of multiple paragraphs", '<p>one</p><p>two</p>', () => selectText(getEditor(), 'one', 'two'), `${Figure}<p><br></p>`],
      ["instead of parts of multiple paragraphs", '<p>one</p><p>two</p>', () => selectText(getEditor(), 'ne', 't'), `<p>o</p>${Figure}<p>wo</p>`],
      ["instead of everything", '<p>one</p><p>two</p>', () => document.getSelection()?.selectAllChildren(getEditor()), `${Figure}<p><br></p>`],
      ["below a caption that is selected", captioned, () => selectText(getEditor(), 'caption'), `${captioned}${Figure}<p><br></p>`],
      ["below a list", '<ul><li>one</li><li>two</li></ul>', () => placeCaret(getEditor(), 'one', 'after'), `<ul><li>one</li><li>two</li></ul>${Figure}<p><br></p>`],
      ["between blocks", '<p>one</p><p>two</p>', () => document.getSelection()?.collapse(getEditor(), 1), `<p>one</p>${Figure}<p>two</p>`]
    ])("inserts an image %s", async (_, content, select, expected) => {
      openDocument(content);
      select();
      await insertImage(ImagePath);

      expect(save()).toBe(expected);
    });

    it("shows an alert when inserting something other than an image", async () => {
      openDocument('<p>one two</p>');
      press('Insert file');
      expect(window.action).toMatchObject({ prompt: "Enter the path of the image or video to insert", defaultValue: Documents });
      await answerPrompt('libraries.txt');

      expect(window.action).toMatchObject({ action: 'alert', alert: "Only images and videos from the file system can be inserted" });
      expect(save()).toBe('<p>one two</p>');
    });

    describe("captions", () => {
      it("writes a caption, and continues below it with enter", async () => {
        openDocument('<p>one two</p>');
        placeCaret(getEditor(), 'one', 'after');
        await insertImage(ImagePath);
        expect(find('figcaption').dataset.placeholder).toBe("Add a caption");

        type('caption');
        expect(pressKey('Enter')).toBe(true);

        expect(saveWithCaret()).toBe(`<p>one</p>${captioned}<p>|<br></p><p>two</p>`);
      });

      it("continues in an existing empty paragraph with enter", () => {
        openDocument(`${captioned}<p><br></p>`);
        placeCaret(getEditor(), 'caption', 'after');
        pressKey('Enter');

        expect(saveWithCaret()).toBe(`${captioned}<p>|<br></p>`);
      });

      it("only selects the image with backspace when the caption is empty", () => {
        openDocument(captioned);
        placeCaret(getEditor(), 'caption', 'before');
        expect(pressKey('Backspace')).toBe(false);
        expect(isSelected('figure')).toBe(false);

        find('figcaption').textContent = '';
        document.getSelection()?.collapse(find('figcaption'), 0);
        expect(pressKey('a')).toBe(false);
        expect(isSelected('figure')).toBe(false);

        expect(pressKey('Backspace')).toBe(true);
        expect(isSelected('figure')).toBe(true);
      });

      it("only contains plain text on a single line", () => {
        openDocument(captioned);
        placeCaret(getEditor(), 'caption', 'after');

        for (const name of ['Heading 1', 'Bulleted list']) { press(name); }
        paste({ text: ' one\r\n  two', html: '<div data-edittext-clipboard><h1>one</h1></div>' });

        expect(saveWithCaret()).toBe(captioned.replace('caption<', 'caption one two|<'));
      });

      it("leaves copying the text of a caption to the browser", () => {
        openDocument(captioned);
        selectText(getEditor(), 'caption');

        expect(copy('copy')).toEqual({});
      });
    });

    describe("selecting", () => {
      it.each([
        ["the first block", `${Figure}<p>one</p>`, '<p>|one</p>'],
        ["the last block", `<p>one</p>${Figure}`, '<p>|one</p>'],
        ["next to a line", `${Figure}<hr><p>one</p>`, '|<hr><p>one</p>'],
        ["the only block", Figure, '<p>|<br></p>']
      ])("removes a selected image that is %s", (_, content, expected) => {
        openDocument(content);
        clickOn('img');
        expect(isSelected('figure')).toBe(true);

        expect(pressKey('Delete')).toBe(true);
        expect(saveWithCaret()).toBe(expected);
      });

      it.each([
        ['Backspace', 'two', 'before', '<p>one</p><p>|two</p>'],
        ['Delete', 'one', 'after', '<p>one</p><p>|two</p>']
      ] as const)("selects the image next to the caret with %s, before removing it", (key, text, position, expected) => {
        openDocument(`<p>one</p>${Figure}<p>two</p>`);
        placeCaret(getEditor(), text, position);

        expect(pressKey(key)).toBe(true);
        expect(isSelected('figure')).toBe(true);

        pressKey(key);
        expect(saveWithCaret()).toBe(expected);
      });

      it.each([
        ['Backspace', 't', 'after'],
        ['Delete', 'on', 'after'],
        ['Delete', 'two', 'after'],
        ['Enter', 'two', 'before']
      ] as const)("doesn't select an image with %s when the caret is not next to it", (key, text, position) => {
        openDocument(`<p>one</p>${Figure}<p>two</p>`);
        placeCaret(getEditor(), text, position);

        expect(pressKey(key)).toBe(false);
        expect(isSelected('figure')).toBe(false);
      });

      it("stops when something else is used", () => {
        openDocument(`<p>one</p>${Figure}`);

        clickOn('img');
        pressKey('Shift');
        expect(isSelected('figure')).toBe(true);
        pressKey('a');
        expect(isSelected('figure')).toBe(false);

        clickOn('img');
        clickOn('figcaption');
        expect(isSelected('figure')).toBe(false);

        clickOn('img');
        placeCaret(getEditor(), 'one', 'after');
        press('Heading 1');
        expect(isSelected('figure')).toBe(false);
      });
    });

    describe("moving with cut and paste", () => {
      function cutImage(): Record<string, string> {
        clickOn('img');
        // The shortcut only selects the image, the browser has to continue with cutting it
        expect(shortcut('x')).toBe(false);

        return copy('cut');
      }

      it("moves the image", () => {
        openDocument(`<p>one</p>${Figure}<p>two</p>`);
        const data = cutImage();
        expect(save()).toBe('<p>one</p><p>two</p>');

        placeCaret(getEditor(), 'two', 'after');
        paste({ html: data['text/html'] });
        expect(saveWithCaret()).toBe(`<p>one</p><p>two</p>${Figure}<p>|<br></p>`);
      });

      it("places the image back between the blocks", () => {
        openDocument(`<p>one</p>${Figure}<p>two</p>`);
        paste({ html: cutImage()['text/html'] });

        expect(saveWithCaret()).toBe(`<p>one</p>${Figure}<p>|two</p>`);
      });

      it("pastes text in a new paragraph instead of the image", () => {
        openDocument(`<p>one</p>${Figure}<p>two</p>`);
        cutImage();
        paste({ text: 'three' });

        expect(saveWithCaret()).toBe('<p>one</p><p>three|</p><p>two</p>');
      });
    });

    // jsdom doesn't have a layout, so it can't look up what is at the position of the mouse
    describe("dropping", () => {
      const lookups = ['elementsFromPoint', 'caretPositionFromPoint', 'caretRangeFromPoint'];

      beforeEach(() => {
        openDocument('<p>one two</p>');
        Object.assign(document, { elementsFromPoint: () => [] });
      });

      afterEach(() => { lookups.forEach(name => Reflect.deleteProperty(document, name)); });

      function drop(...paths: string[]): void {
        const nodes = paths.map(path => ({ item: unwrap(desktop.fileSystem.getNode(path)), position: { x: 10, y: 20 }, offset: { x: 1, y: 2 } }));
        fireEvent(getEditor(), new CustomEvent(FileSystemItemDragDrop, { detail: { nodes } }));
      }

      it("adds the images to the end when there is nothing at the position", () => {
        drop(`${Documents}libraries.txt`, ImagePath);
        expect(save()).toBe(`<p>one two</p>${Figure}<p><br></p>`);
      });

      it("shows an alert when there are no images", () => {
        drop(`${Documents}libraries.txt`);

        expect(window.action).toMatchObject({ action: 'alert', alert: "Only images and videos from the file system can be inserted" });
        expect(save()).toBe('<p>one two</p>');
      });

      it.each([
        ['caretPositionFromPoint', (offsetNode: Node, offset: number) => ({ offsetNode, offset })],
        ['caretRangeFromPoint', (node: Node, offset: number) => {
          const range = document.createRange();
          range.setStart(node, offset);

          return range;
        }]
      ])("adds the images below the mouse with %s", (name, createPosition) => {
        // The icon that is being dragged
        const icon = document.createElement('div');
        icon.style.visibility = 'visible';

        const lookup = vi.fn(() => {
          expect(icon.style.visibility).toBe('hidden');
          return createPosition(find('p').firstChild as Text, 3);
        });

        Object.assign(document, { elementsFromPoint: () => [icon, getEditor(), document.body], [name]: lookup });
        vi.spyOn(getEditor(), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 200, 640, 480));

        drop(ImagePath);

        expect(lookup).toHaveBeenCalledExactlyOnceWith(111, 222);
        expect(icon.style.visibility).toBe('visible');
        expect(document.body.style.visibility).toBe('');
        expect(save()).toBe(`<p>one</p>${Figure}<p>two</p>`);
      });

      it("doesn't let the browser drop content by itself", () => {
        expect(fireEvent.dragOver(getEditor())).toBe(false);
        expect(fireEvent.drop(getEditor())).toBe(false);
      });

      it("ignores a position outside of the editor", () => {
        Object.assign(document, { caretPositionFromPoint: () => ({ offsetNode: document.body, offset: 0 }) });

        drop(ImagePath);
        expect(save()).toBe(`<p>one two</p>${Figure}<p><br></p>`);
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

    it("keeps the format when only formatted text is copied", () => {
      selectText(getEditor(), 'two');
      copyTo('three');

      expect(save()).toBe('<p>one <b>two</b></p><p>three<b>two</b></p>');
    });

    it("doesn't nest the format when it is pasted in text with the same format", () => {
      selectText(getEditor(), 'two');
      copyTo('tw');

      expect(save()).toBe('<p>one <b>twtwoo</b></p><p>three</p>');
    });

    it("only uses the text of content from somewhere else", () => {
      placeCaret(getEditor(), 'three', 'after');
      expect(paste({ text: 'four', html: '<h1 style="color: red">four</h1>' })).toBe(true);

      expect(save()).toBe('<p>one <b>two</b></p><p>threefour</p>');
    });

    it.each([' four', ' '])("keeps the space at the start of the pasted text '%s'", (text) => {
      placeCaret(getEditor(), 'three', 'after');
      paste({ text });

      expect(getEditor().textContent).toBe(`one twothree${text}`);
    });

    it("pastes every line as a paragraph", () => {
      placeCaret(getEditor(), 'thr', 'after');
      paste({ text: '1\n<2>\n3' });

      expect(save()).toBe('<p>one <b>two</b></p><p>thr1</p><p>&lt;2&gt;</p><p>3ee</p>');
    });

    it.each([
      ["a heading", '<h1>four</h1>', '<p>thr</p><h1>four|ee</h1>'],
      ["multiple blocks", '<p>four</p><h1>five</h1>', '<p>thrfour</p><h1>five|ee</h1>'],
      ["text before a block", 'fo<b>ur</b><h1>five</h1>', '<p>thrfo<b>ur</b></p><h1>five|ee</h1>'],
      ["a block with nothing but whitespace around it", ' <h1>four</h1> <p> </p>', '<p>thr</p><h1>four|ee</h1>'],
      ["a bulleted list", '<ul><li>four</li><li>five</li></ul>', '<p>thr</p><ul><li>four</li><li>five|</li></ul><p>ee</p>'],
      ["a numbered list", '<ol><li>four</li></ol>', '<p>thr</p><ol><li>four|</li></ol><p>ee</p>'],
      ["a horizontal line", '<hr>', '<p>thr</p><hr><p>|ee</p>'],
      ["an image", Figure, `<p>thr</p>${Figure}<p>|ee</p>`],
      ["an image without a figure", `<img data-path="${ImagePath}">`, `<p>thr</p>${Figure}<p>|ee</p>`],
      ["an image within a paragraph", `<p>four<img data-path="${ImagePath}"></p>`, `<p>thrfour</p>${Figure}<p>|ee</p>`],
      ["a paragraph with only an image", `<p><img data-path="${ImagePath}"></p>`, `<p>thr</p>${Figure}<p>|ee</p>`]
    ])("pastes %s in a paragraph", (_, html, expected) => {
      placeCaret(getEditor(), 'thr', 'after');
      pasteRich(html);

      expect(saveWithCaret()).toBe(`<p>one <b>two</b></p>${expected}`);
    });

    it("replaces an empty paragraph with the pasted block", () => {
      selectText(getEditor(), 'three');
      pasteRich('<h1>four</h1>');

      expect(saveWithCaret()).toBe('<p>one <b>two</b></p><h1>four|</h1>');
    });

    it("shows the format of the pasted text", () => {
      placeCaret(getEditor(), 'three', 'after');
      pasteRich('<h1>four</h1>');

      expect(isActive('Heading 1')).toBe(true);
    });

    it("doesn't change anything without a selection", () => {
      placeCaret(getEditor(), 'three', 'after');

      expect(copy('cut')).toEqual({});
      expect(save()).toBe('<p>one <b>two</b></p><p>three</p>');
    });

    it("leaves room to type after cutting everything", () => {
      document.getSelection()?.selectAllChildren(getEditor());
      copy('cut');

      expect(saveWithCaret()).toBe('<p>|<br></p>');
    });

    it("replaces a selection in multiple paragraphs", () => {
      selectText(getEditor(), 'wo', 'th');
      paste({ text: 'four' });

      expect(save()).toBe('<p>one <b>tfour</b>ree</p>');
    });

    it("continues at the start of the selection after cutting multiple paragraphs", () => {
      selectText(getEditor(), 'ne', 'th');
      copy('cut');
      type('four');

      expect(save()).toBe('<p>ofourree</p>');
    });
  });

  it("pastes blocks below a list", () => {
    openDocument('<ul><li>one</li><li>two</li></ul>');
    placeCaret(getEditor(), 'one', 'after');
    pasteRich('<h1>three</h1>');

    expect(saveWithCaret()).toBe('<ul><li>one</li><li>two</li></ul><h1>three|</h1>');
  });

  it("keeps the list when multiple items are copied", () => {
    const list = '<ol><li>one</li><li>two</li></ol>';

    openDocument(`${list}<p>end</p>`);
    selectText(getEditor(), 'one', 'two');
    copyTo('end');

    expect(save()).toBe(`${list}<p>end</p>${list}`);
  });

  it("continues in a single item after cutting multiple items", () => {
    openDocument('<ul><li>one</li><li>two</li><li>three</li></ul>');
    selectText(getEditor(), 'one', 'two');
    copy('cut');
    expect(save()).toBe('<ul><li><br></li><li>three</li></ul>');

    type('four');
    expect([...getEditor().querySelectorAll('li')].map(item => item.textContent)).toEqual(['four', 'three']);
  });
});
