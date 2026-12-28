// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Terminal } from "@xterm/xterm";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { ansiStringLength, ansiStringPadEnd, ansiStringPadStart, stripAnsi, TerminalManager } from "./TerminalManager";

// jsdom doesn't support the canvas, which is used by xterm to parse colors
vi.hoisted(() => { HTMLCanvasElement.prototype.getContext = () => null; });

const Red = '\x1b[31m';
const Reset = '\x1b[39m';

describe("ansi strings", () => {
  const text = `${Red}red${Reset} text`;

  it("ignores the colors in the length", () => {
    expect(ansiStringLength(text)).toBe(8);
    expect(ansiStringLength('text')).toBe(4);
    expect(ansiStringLength('')).toBe(0);
  });

  it("can strip the colors", () => {
    expect(stripAnsi(text)).toBe('red text');
    expect(stripAnsi('')).toBe('');
  });

  it("ignores the colors when padding", () => {
    expect(ansiStringPadStart(text, 10)).toBe(`  ${text}`);
    expect(ansiStringPadEnd(text, 10, '.')).toBe(`${text}..`);
    expect(ansiStringPadEnd(text, 4)).toBe(text);
  });
});

describe("TerminalManager", () => {
  const Prompt = 'j-os :: ~ % ';

  type KeyHandler = Parameters<Terminal['onKey']>[0];

  let desktop: TestDesktop;
  let terminal: Terminal;
  let manager: TerminalManager;
  let sendKey: KeyHandler;

  beforeEach(async () => {
    vi.stubGlobal("ResizeObserver", class {
      public observe() {}
      public disconnect() {}
    });

    desktop = createDesktop();
    terminal = new Terminal();

    // Rendering isn't supported by jsdom, but the buffer still contains everything that would be visible
    vi.spyOn(terminal, "open").mockImplementation(() => {});
    Object.defineProperty(terminal, "onKey", { value: (handler: KeyHandler) => { sendKey = handler; } });

    const element = document.createElement("div");
    Object.defineProperties(element, { clientWidth: { value: 800 }, clientHeight: { value: 800 } });

    manager = new TerminalManager(terminal, element, desktop.manager, desktop.apis);
    manager.bind();
    await flush();
    manager.clear(); // Removes the welcome message
  });

  afterEach(() => {
    manager.dispose();
    vi.unstubAllGlobals();
  });

  function press(code: string, key: string = ''): void {
    sendKey({ key, domEvent: new KeyboardEvent("keydown", { code }) });
  }

  function type(text: string): void {
    for (const char of text) { press('', char); }
  }

  function enter(command: string): void {
    type(command);
    press('Enter', '\r');
  }

  // The terminal processes everything that is written to it asynchronously
  function flush(): Promise<void> {
    return new Promise(resolve => { terminal.write('', resolve); });
  }

  async function screen(): Promise<string[]> {
    await flush();

    const buffer = terminal.buffer.active;
    const lines: string[] = [];

    for (let i = 0; i < buffer.length; i++) {
      lines.push(buffer.getLine(i)?.translateToString(true) ?? '');
    }

    return lines.slice(0, lines.findLastIndex(line => line.length > 0) + 1);
  }

  async function currentPrompt(): Promise<string | undefined> {
    return (await screen()).at(-1);
  }

  it("runs the command and shows a new prompt", async () => {
    enter('pwd');

    expect(await screen()).toEqual([`${Prompt}pwd`, '/Users/joey/', Prompt]);
  });

  it("shows the current directory in the prompt", async () => {
    enter('cd Documents');

    expect(await currentPrompt()).toBe('j-os :: ~/Documents/ % ');
  });

  it("can be cleared", async () => {
    enter('pwd');
    type('clear');
    await flush();
    press('Enter', '\r');

    expect(await screen()).toEqual([Prompt]);
  });

  it("wraps a command that is longer than a single line", async () => {
    const command = 'a'.repeat(100);
    type(command);

    expect((await screen()).join('')).toBe(Prompt + command);
  });

  describe("editing the command", () => {
    it("removes the character before the cursor with a backspace", async () => {
      type('pwdd');
      press('Backspace');
      expect(await currentPrompt()).toBe(`${Prompt}pwd`);

      press('ArrowLeft');
      press('Backspace');
      expect(await currentPrompt()).toBe(`${Prompt}pd`);
    });

    it("inserts characters at the cursor", async () => {
      type('pd');
      press('ArrowLeft');
      type('w');
      expect(await currentPrompt()).toBe(`${Prompt}pwd`);

      press('ArrowRight');
      type('!');
      expect(await currentPrompt()).toBe(`${Prompt}pwd!`);
    });

    it("keeps the cursor within the command", async () => {
      type('b');
      press('ArrowRight');
      press('ArrowRight');
      type('c');

      for (let i = 0; i < 5; i++) { press('ArrowLeft'); }
      press('Backspace');
      type('a');

      expect(await currentPrompt()).toBe(`${Prompt}abc`);
    });

    it("ignores shortcuts and function keys", async () => {
      sendKey({ key: 'c', domEvent: new KeyboardEvent("keydown", { code: 'KeyC', ctrlKey: true }) });
      press('F5', '\x1b[15~');

      expect(await currentPrompt()).toBe(Prompt);
    });

    // FIXME: Known bug, every key with a length of 1 is inserted, which includes control characters. Replace it.fails with it once fixed.
    it.fails("ignores the escape key", async () => {
      press('Escape', '\x1b');
      enter('pwd');

      expect(await screen()).toContain('/Users/joey/');
    });

    // FIXME: Known bug, only the regular enter key is handled. Replace it.fails with it once fixed.
    it.fails("runs the command with the enter key of the numpad", async () => {
      type('pwd');
      press('NumpadEnter', '\r');

      expect(await screen()).toContain('/Users/joey/');
    });
  });

  describe("history", () => {
    it("goes through the previous commands", async () => {
      enter('pwd');
      enter('ls');
      type('new');

      press('ArrowUp');
      expect(await currentPrompt()).toBe(`${Prompt}ls`);

      press('ArrowUp');
      press('ArrowUp');
      expect(await currentPrompt()).toBe(`${Prompt}pwd`);

      press('ArrowDown');
      expect(await currentPrompt()).toBe(`${Prompt}ls`);

      press('ArrowDown');
      expect(await currentPrompt()).toBe(`${Prompt}new`);
    });

    it("doesn't contain empty commands", async () => {
      enter('pwd');
      enter('');
      press('ArrowUp');

      expect(await currentPrompt()).toBe(`${Prompt}pwd`);
    });

    // FIXME: Known bug, insertBackspace() doesn't update the command that is kept while going through the history. Replace it.fails with it once fixed.
    it.fails("returns to the new command, including the removed characters", async () => {
      enter('pwd');
      type('new');
      press('Backspace');

      press('ArrowUp');
      press('ArrowDown');

      expect(await currentPrompt()).toBe(`${Prompt}ne`);
    });
  });

  describe("autocomplete", () => {
    it("completes the command with a tab", async () => {
      type('cd Doc');
      press('Tab', '\t');

      expect(await currentPrompt()).toBe(`${Prompt}cd Documents/`);
    });

    it("only uses the part before the cursor", async () => {
      type('pw /');
      press('ArrowLeft');
      press('ArrowLeft');
      press('Tab', '\t');

      expect(await currentPrompt()).toBe(`${Prompt}pwd  /`);
    });

    it("shows the options and keeps the command", async () => {
      type('c');
      press('Tab', '\t');

      expect(await screen()).toEqual([`${Prompt}c`, 'cat    cd     clear', `${Prompt}c`]);
    });
  });

  describe("output", () => {
    beforeEach(() => { manager.resetResponseLines(); });

    it("is kept when it isn't shown", async () => {
      manager.disableOutput();
      manager.writeResponse('one');
      manager.writeResponseLines(['two', 'three']);

      expect(manager.getResponseLines()).toEqual(['one', 'two', 'three']);
      expect(await screen()).toEqual([Prompt]);
    });

    // FIXME: Known bug, writeResponseLines() adds the lines itself, after which writeResponse() adds them again. Replace it.fails with it once fixed.
    it.fails("only keeps every line once when it is shown", () => {
      manager.enableOutput();
      manager.writeResponseLines(['one', 'two']);

      expect(manager.getResponseLines()).toEqual(['one', 'two']);
    });
  });
});
