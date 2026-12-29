// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Terminal } from "@xterm/xterm";
import { cursorHide, cursorShow } from "ansi-escapes";
import { unwrap } from "result";
import type { FileSystemDirectory } from "@/apis/FileSystem/FileSystem";
import type { Program } from "@/programs/Programs";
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
    expect(ansiStringPadEnd('text', 6)).toBe('text  ');
  });

  it("doesn't change text that is already long enough when padding", () => {
    expect(ansiStringPadStart(text, 4)).toBe(text);
    expect(ansiStringPadEnd(text, 4)).toBe(text);
  });

  it.each(['[1] item', 'a [b] m'])("doesn't see the brackets in '%s' as a color", (text) => {
    expect(ansiStringLength(text)).toBe(text.length);
    expect(stripAnsi(text)).toBe(text);
  });

  it("only sees an escape character that is followed by a bracket as a color", () => {
    expect(ansiStringLength('\x1btext')).toBe(4);
    expect(stripAnsi('\x1btext')).toBe('text');
  });
});

describe("TerminalManager", () => {
  const Prompt = 'j-os :: ~ % ';

  type KeyHandler = Parameters<Terminal['onKey']>[0];

  let desktop: TestDesktop;
  let terminal: Terminal;
  let manager: TerminalManager;
  let sendKey: KeyHandler;
  let element: HTMLElement;
  let resize: () => void;

  const observe = vi.fn();
  const disconnect = vi.fn();

  // The size is based on the hardcoded size of a character, which is 9.6 by 17 pixels
  const Columns = 83;
  const Rows = 47;

  beforeEach(async () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }

      public observe = observe;
      public disconnect = disconnect;
    });

    desktop = createDesktop();
    terminal = new Terminal();

    // Rendering isn't supported by jsdom, but the buffer still contains everything that would be visible
    vi.spyOn(terminal, "open").mockImplementation(() => {});
    Object.defineProperty(terminal, "onKey", { value: (handler: KeyHandler) => { sendKey = handler; } });

    element = document.createElement("div");
    Object.defineProperties(element, { clientWidth: { value: 800 }, clientHeight: { value: 800 } });

    manager = new TerminalManager(terminal, element, desktop.manager, desktop.apis);
    manager.bind();
    await flush();
    manager.clear(); // Removes the welcome message
  });

  afterEach(() => {
    manager.dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  function getDirectory(path: string): FileSystemDirectory {
    const directory = unwrap(desktop.fileSystem.getDirectory(path));
    if (!directory) { throw new Error(`${path} doesn't exist`); }

    return directory;
  }

  function addProgram(appName: string, program: Program): void {
    desktop.fileSystem.addProgram(getDirectory('/bin'), { appName, program });
  }

  // Adds a program that responds with the given lines
  function addOutput(appName: string, lines: string[]): void {
    addProgram(appName, (shell) => { shell.getTerminal().writeResponseLines(lines); });
  }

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

  async function cursor(): Promise<{ x: number, y: number }> {
    await flush();

    return { x: terminal.buffer.active.cursorX, y: terminal.buffer.active.cursorY };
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

  it("removes the command that is being typed when it is cleared", async () => {
    type('pwd');
    manager.clear();

    expect(await screen()).toEqual([Prompt]);
  });

  describe("starting", () => {
    it("fills the element", () => {
      expect(terminal.open).toHaveBeenCalledExactlyOnceWith(element);
      expect([terminal.cols, terminal.rows]).toEqual([Columns, Rows]);
    });

    it("shows a welcome message, the available commands and the prompt", async () => {
      const startup = new TerminalManager(terminal, element, desktop.manager, desktop.apis);
      startup.bind();

      const lines = await screen();
      startup.dispose();

      expect(lines).toContain('Authorized use only.');
      expect(lines).toContain('Available commands:');
      expect(lines.at(-1)).toBe(Prompt);
    });
  });

  describe("resizing", () => {
    it("uses the actual size of a character to fill the element", () => {
      expect(observe).toHaveBeenCalledExactlyOnceWith(element);

      // These internals are only available after the terminal is rendered
      const { _core: core } = terminal as unknown as Record<'_core', object>;
      Reflect.set(core, '_renderService', { dimensions: { css: { cell: { width: 10, height: 30 } } } });
      const resizeTerminal = vi.spyOn(terminal, "resize").mockImplementation(() => {});

      resize();
      Reflect.set(core, '_renderService', undefined);

      expect(resizeTerminal).toHaveBeenCalledExactlyOnceWith(80, 26);
    });
  });

  describe("disposing", () => {
    it("cleans up the terminal and stops observing the element", () => {
      const dispose = vi.spyOn(terminal, "dispose");
      manager.dispose();

      expect(dispose).toHaveBeenCalledOnce();
      expect(disconnect).toHaveBeenCalledOnce();
    });

    it("doesn't follow the current directory anymore", () => {
      const write = vi.spyOn(terminal, "write");
      manager.dispose();
      desktop.fileSystem.renameNode(getDirectory('/Users/joey'), 'new');

      expect(write).not.toHaveBeenCalled();
    });

    it("is possible before the terminal is shown", () => {
      const unused = new TerminalManager(new Terminal(), element, desktop.manager, desktop.apis);

      expect(() => unused.dispose()).not.toThrow();
    });
  });

  describe("refreshing the prompt", () => {
    it("shows the new name of the current directory", async () => {
      desktop.fileSystem.renameNode(getDirectory('/Users/joey'), 'new');

      expect(await screen()).toEqual(['j-os :: /Users/new/ % ']);
    });

    it("waits until the command is finished", async () => {
      addProgram('test', (shell) => {
        shell.getTerminal().refreshPrompt();
        shell.getTerminal().writeResponse('done');
      });
      enter('test');

      expect(await screen()).toEqual([`${Prompt}test`, 'done', Prompt]);

      // Should be possible again after the command
      desktop.fileSystem.renameNode(getDirectory('/Users/joey'), 'new');
      expect(await currentPrompt()).toBe('j-os :: /Users/new/ % ');
    });
  });

  describe("wrapping", () => {
    it("wraps a command that is longer than a single line", async () => {
      const command = 'a'.repeat(100);
      type(command);

      expect((await screen()).join('')).toBe(Prompt + command);
      expect(await cursor()).toEqual({ x: Prompt.length + 100 - Columns, y: 1 });
    });

    it("removes every line of the previous command", async () => {
      enter('pwd');
      type('a'.repeat(100));
      press('ArrowUp');

      expect(await screen()).toEqual([`${Prompt}pwd`, '/Users/joey/', `${Prompt}pwd`]);
    });

    it.each([
      ["an empty line", '', ['']],
      ["a line that just fits", 'a'.repeat(83), ['a'.repeat(83)]],
      ["a line that is one character too long", 'a'.repeat(84), ['a'.repeat(83), 'a']],
      ["a line that only fits without its colors", `${Red}${'a'.repeat(82)}${Reset}`, ['a'.repeat(82)]],
      ["a colored line that is too long", `${Red}${'a'.repeat(90)}${Reset}`, ['a'.repeat(83), 'a'.repeat(7)]],
      ["a line with brackets that is too long", `[a]${'b'.repeat(90)}`, [`[a]${'b'.repeat(80)}`, 'b'.repeat(10)]],
      [
        "multiple lines, of which only the first one has colors",
        `${Red}a${Reset}`.repeat(10) + 'b'.repeat(300),
        ['a'.repeat(10) + 'b'.repeat(73), 'b'.repeat(83), 'b'.repeat(83), 'b'.repeat(61)]
      ]
    ])("continues directly below %s", async (_, line, expected) => {
      addOutput('test', [line, 'next']);
      enter('test');

      expect(await screen()).toEqual([`${Prompt}test`, ...expected, 'next', Prompt]);
    });
  });

  describe("scrolling", () => {
    const lines = Array.from({ length: 60 }, (_, index) => `line ${index}`);

    beforeEach(async () => {
      addOutput('test', lines);
      enter('test');
      await flush();
    });

    it("keeps the prompt below the output", async () => {
      type('pwd');

      expect(await screen()).toEqual([`${Prompt}test`, ...lines, `${Prompt}pwd`]);
      expect(await cursor()).toEqual({ x: Prompt.length + 3, y: Rows - 1 });
    });

    // The terminal only knows how far it is scrolled after processing the previous character
    async function typeSlowly(text: string): Promise<void> {
      for (const char of text) {
        type(char);
        await flush();
      }
    }

    it("removes every line of the previous command", async () => {
      await typeSlowly('a'.repeat(100));
      press('ArrowUp');

      expect((await screen()).slice(61)).toEqual([`${Prompt}test`]);
    });

    it("keeps the lines of a long command together", async () => {
      await typeSlowly('ab'.repeat(50));

      expect((await screen()).slice(61).join('')).toBe(Prompt + 'ab'.repeat(50));

      // The first line of the command has been moved up
      for (let i = 0; i < 40; i++) { press('ArrowLeft'); }
      expect(await cursor()).toEqual({ x: Prompt.length + 60, y: Rows - 2 });

      press('Backspace');
      expect((await screen()).slice(61).join('')).toBe(`${Prompt}${'ab'.repeat(29)}a${'ab'.repeat(20)}`);
    });
  });

  describe("cursor", () => {
    function written(action: () => void): unknown[] {
      const write = vi.spyOn(terminal, "write");
      action();

      return write.mock.calls.map(([content]) => content);
    }

    it.each([
      ["the prompt is updated", () => { type('a'); }],
      ["a response is written", () => { manager.writeResponse('response'); }]
    ])("is hidden while %s", (_, action) => {
      const output = written(action);

      expect(output.at(0)).toBe(cursorHide);
      expect(output.at(-1)).toBe(cursorShow);
    });

    it("moves through the command", async () => {
      type('pwd');
      expect(await cursor()).toEqual({ x: Prompt.length + 3, y: 0 });

      press('ArrowLeft');
      expect(await cursor()).toEqual({ x: Prompt.length + 2, y: 0 });

      press('ArrowRight');
      expect(await cursor()).toEqual({ x: Prompt.length + 3, y: 0 });
    });

    it("stays within the command", async () => {
      type('ab');
      press('ArrowRight');
      expect(await cursor()).toEqual({ x: Prompt.length + 2, y: 0 });

      for (let i = 0; i < 5; i++) { press('ArrowLeft'); }
      expect(await cursor()).toEqual({ x: Prompt.length, y: 0 });
    });

    it("stays at the same position while editing the command", async () => {
      type('pd');
      press('ArrowLeft');
      type('w');
      expect(await cursor()).toEqual({ x: Prompt.length + 2, y: 0 });

      press('Backspace');
      expect(await cursor()).toEqual({ x: Prompt.length + 1, y: 0 });
    });
  });

  describe("sounds", () => {
    beforeEach(() => {
      vi.spyOn(desktop.apis.sound, "play").mockReturnValue(0);
      vi.spyOn(Math, "random").mockReturnValue(0);
    });

    it("plays a sound when a key is pressed", () => {
      press('KeyA', 'a');

      expect(desktop.apis.sound.play).toHaveBeenCalledExactlyOnceWith('/sounds/key_down_1.mp3', 0.6);
    });

    it("doesn't play the sound of the space bar, as that is already done by the PeripheralSounds", () => {
      press('Space', ' ');

      expect(desktop.apis.sound.play).not.toHaveBeenCalled();
    });

    it("only plays the sound once while a key is held down", async () => {
      press('KeyA', 'a');
      sendKey({ key: 'a', domEvent: new KeyboardEvent("keydown", { code: 'KeyA', repeat: true }) });

      expect(desktop.apis.sound.play).toHaveBeenCalledOnce();
      expect(await currentPrompt()).toBe(`${Prompt}aa`);
    });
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

    it.each([
      ["escape", 'Escape', '\x1b'],
      ["delete", '', '\x7f']
    ])("ignores the control character of the %s key", async (_, code, key) => {
      press(code, key);
      enter('pwd');

      expect(await screen()).toContain('/Users/joey/');
    });

    it("runs the command with the enter key of the numpad", async () => {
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

    it("is empty at the start", async () => {
      press('ArrowUp');

      expect(await currentPrompt()).toBe(Prompt);
    });

    it("returns to an empty prompt when nothing has been typed yet", async () => {
      type('new');
      press('Enter', '\r');
      press('ArrowUp');
      press('ArrowDown');

      expect(await currentPrompt()).toBe(Prompt);
    });

    it("keeps the new command when there is nothing to autocomplete in the previous command", async () => {
      enter('unknown');
      type('new');

      press('ArrowUp');
      press('Tab', '\t');
      press('ArrowDown');

      expect(await currentPrompt()).toBe(`${Prompt}new`);
    });

    it("doesn't contain empty commands", async () => {
      enter('pwd');
      enter('');
      press('ArrowUp');

      expect(await currentPrompt()).toBe(`${Prompt}pwd`);
    });

    it("returns to the new command, including the removed characters", async () => {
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

    it("shows which options are a directory", async () => {
      type('cd D');
      press('Tab', '\t');

      const [, options] = await screen();
      expect(options.trim().split(/\s+/).toSorted()).toEqual(['Desktop/', 'Documents/']);
    });

    it("shows the options in columns from top to bottom when these don't fit on a single line", async () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory('/Users/joey'), 'files', true, true);
      const names = Array.from({ length: 8 }, (_, index) => `${index}-file-name`);
      // The last added file is listed first
      for (const name of names.toReversed()) { desktop.fileSystem.addTextFile(directory, name, '', true); }

      type('cat files/');
      press('Tab', '\t');

      // There is only room for four names, as each of them needs 17 characters including the gap
      expect(await screen()).toEqual([
        `${Prompt}cat files/`,
        '0-file-name.txt  2-file-name.txt  4-file-name.txt  6-file-name.txt',
        '1-file-name.txt  3-file-name.txt  5-file-name.txt  7-file-name.txt',
        `${Prompt}cat files/`
      ]);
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

    it("can be shown again", async () => {
      manager.disableOutput();
      manager.writeResponse('hidden');
      manager.enableOutput();
      manager.writeResponse('this should be shown');

      expect(await screen()).toEqual(['this should be shown']);
    });

    it("only keeps every line once when it is shown", () => {
      manager.enableOutput();
      manager.writeResponseLines(['one', 'two']);

      expect(manager.getResponseLines()).toEqual(['one', 'two']);
    });
  });
});
