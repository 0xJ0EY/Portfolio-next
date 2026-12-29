import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemDirectory, FileSystemTextFile } from "@/apis/FileSystem/FileSystem";
import { Program } from "@/programs/Programs";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { Shell } from "./Shell";
import { stripAnsi } from "./TerminalManager";

const Home = '/Users/joey/';

// Has the same behaviour as the TerminalManager, but only keeps track of the output that would be shown
function createTerminal() {
  let responseLines: string[] = [];
  let showOutput = true;
  const output: string[] = [];

  function writeResponse(response: string) {
    responseLines.push(response);
    if (showOutput) { output.push(stripAnsi(response)); }
  }

  return {
    output,
    clear: vi.fn(),
    refreshPrompt: vi.fn(),
    writeResponse,
    writeResponseLines: (lines: string[]) => { lines.forEach(writeResponse); },
    resetResponseLines: () => { responseLines = []; },
    getResponseLines: () => responseLines,
    enableOutput: () => { showOutput = true; },
    disableOutput: () => { showOutput = false; }
  };
}

describe("Shell", () => {
  let desktop: TestDesktop;
  let terminal: ReturnType<typeof createTerminal>;
  let shell: Shell;

  beforeEach(() => {
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 1024 });

    desktop = createDesktop();
    terminal = createTerminal();
    shell = new Shell(terminal, desktop.manager, desktop.apis);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function run(command: string): string[] {
    terminal.output.length = 0;
    shell.process(command);

    return [...terminal.output];
  }

  function getDirectory(path: string): FileSystemDirectory {
    const directory = desktop.fileSystem.getDirectory(path);
    if (!directory.ok) { throw directory.value; }

    return directory.value;
  }

  function addTextFile(name: string, content: string): FileSystemTextFile {
    return desktop.fileSystem.addTextFile(getDirectory(Home), name, content, true);
  }

  function addProgram(appName: string, program: Program): void {
    desktop.fileSystem.addProgram(getDirectory('/bin'), { appName, program });
  }

  function readFile(path: string): string | null {
    const node = desktop.fileSystem.getNode(path);

    return node.ok && node.value.kind === 'textfile' ? node.value.content : null;
  }

  describe("commands", () => {
    it("runs a program, ignoring the case of its name", () => {
      expect(run('pwd')).toEqual([Home]);
      expect(run('PWD')).toEqual([Home]);
    });

    it.each(['"pwd"', "'pwd'", '\\p\\w\\d'])("runs a program when its whole name is quoted or escaped, with %s", (command) => {
      expect(run(command)).toEqual([Home]);
    });

    it("only runs the programs within /bin", () => {
      desktop.fileSystem.addTextFile(getDirectory('/bin'), 'notes', '', true, '');

      expect(run('notes')).toEqual(['jsh: command not found: notes']);
    });

    it("doesn't pass the output of the previous command to the program", () => {
      const program = vi.fn();
      addProgram('test', program);
      run('pwd');
      run('test');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test'], desktop.apis);
    });

    it("passes the arguments to the program", () => {
      const program = vi.fn();
      addProgram('test', program);
      run('test one "two three"');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'one', 'two three'], desktop.apis);
    });

    it("reports unknown commands", () => {
      expect(run('unknown')).toEqual(['jsh: command not found: unknown']);
    });

    it("ignores an empty command", () => {
      expect(run('')).toEqual([]);
      expect(run('  ')).toEqual([]);
    });

    it("can clear the terminal", () => {
      run('clear');

      expect(terminal.clear).toHaveBeenCalledOnce();
    });

    it("can change the prompt", () => {
      expect(stripAnsi(shell.getPromptString())).toBe('j-os :: ~ % ');

      run('ps {hostname} in {path}');
      shell.changeHostname('test');
      expect(shell.getHostname()).toBe('test');
      expect(shell.getPromptString()).toBe('test in ~ ');

      expect(run('ps')).toEqual(['jsh: ps requires a value to be set', 'possible variables: {hostname}, {path}']);
      expect(shell.getPromptString()).toBe('test in ~ ');
    });

    it("opens a file with the matching application", () => {
      run('open Documents/libraries.txt');

      expect(desktop.windows()).toMatchObject([{ title: 'Notes', args: `${Home}Documents/libraries.txt` }]);
    });

    it.each([
      ['my notes', 'open "my notes.txt"'],
      ['my  notes', 'open "my  notes.txt"'],
      ['my "notes"', "open 'my \"notes\".txt'"]
    ])("opens a file with the name '%s'", (name, command) => {
      addTextFile(name, '');
      run(command);

      expect(desktop.windows()).toMatchObject([{ title: 'Notes', args: `${Home}${name}.txt` }]);
    });
  });

  describe("current directory", () => {
    it.each([
      [Home, '~'],
      [`${Home}Documents/`, '~/Documents/'],
      [`${Home}a/b/`, '~/a/b/'],
      [`${Home}a/b/c/`, 'a/b/c/'],
      ['/', '/'],
      ['/Users/', '/Users/'],
      ['/Applications/', '/Applications/'],
      ['/Users/other/', '/Users/other/'],
      ['/other/joey/', '/other/joey/']
    ])("shows %s as %s", (path, expected) => {
      shell.changeDirectory(path);

      expect(shell.getPath()).toBe(path);
      expect(shell.getRelativePath()).toBe(expected);
    });

    it("can be changed with a command", () => {
      run('cd Documents');
      expect(shell.getPath()).toBe(`${Home}Documents/`);

      run('cd ../..');
      expect(shell.getPath()).toBe('/Users/');

      run('cd');
      expect(shell.getPath()).toBe(Home);
    });

    it("stays the same when the new directory doesn't exist", () => {
      expect(run('cd unknown')).toEqual(['cd: no such file or directory: unknown']);
      expect(shell.getPath()).toBe(Home);
    });

    it("follows the directory when it is renamed", () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory(Home), 'old', true, true);
      run('cd old');

      desktop.fileSystem.renameNode(directory, 'new');

      expect(shell.getPath()).toBe(`${Home}new/`);
      expect(terminal.refreshPrompt).toHaveBeenCalled();
    });

    it("follows the home directory from the start", () => {
      desktop.fileSystem.renameNode(getDirectory(Home), 'new');

      expect(shell.getPath()).toBe('/Users/new/');
      expect(shell.getRelativePath()).toBe('/Users/new/');
      expect(terminal.refreshPrompt).toHaveBeenCalled();
    });

    it("can be a directory that doesn't exist", () => {
      expect(() => shell.changeDirectory('/unknown/')).not.toThrow();
      expect(shell.getPath()).toBe('/unknown/');

      // There is no directory to unsubscribe from
      expect(() => shell.dispose()).not.toThrow();
    });

    it("moves to the parent when the directory is deleted", () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory(Home), 'temp', true, true);
      run('cd temp');

      desktop.fileSystem.deleteNode(directory);

      expect(shell.getPath()).toBe(Home);
      expect(terminal.refreshPrompt).toHaveBeenCalled();
    });

    it("isn't followed anymore after the shell is disposed", () => {
      const directory = desktop.fileSystem.addDirectory(getDirectory(Home), 'temp', true, true);
      run('cd temp');

      shell.dispose();
      desktop.fileSystem.deleteNode(directory);

      expect(terminal.refreshPrompt).not.toHaveBeenCalled();
    });
  });

  describe("pipes", () => {
    it("passes the output to the next command, without showing it", () => {
      const program = vi.fn();
      addProgram('test', program);

      expect(run('pwd | test argument')).toEqual([]);
      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'argument', Home], desktop.apis);
    });

    it("shows the output of the last command", () => {
      addProgram('echo', (shell, args) => { shell.getTerminal().writeResponse(args.slice(1).join(' ')); });

      expect(run('pwd | echo | echo')).toEqual([Home]);
    });

    it("keeps the quotes that are in the output", () => {
      const program = vi.fn();
      addProgram('test', program);
      addTextFile('quote', 'she said "hi there"');

      run('cat quote.txt | test');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'she said "hi there"'], desktop.apis);
    });

    it("passes every line of the output", () => {
      const program = vi.fn();
      addProgram('lines', (shell) => { shell.getTerminal().writeResponseLines(['one', 'two']); });
      addProgram('test', program);
      run('lines | test');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'one\r\ntwo'], desktop.apis);
    });

    it("doesn't pass an argument when there is no output", () => {
      const program = vi.fn();
      addProgram('silent', () => {});
      addProgram('test', program);
      run('silent | test');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test'], desktop.apis);
    });

    it("doesn't pass output that has been written to a file", () => {
      const program = vi.fn();
      addProgram('test', program);
      run('pwd > output.txt | test');

      expect(readFile(`${Home}output.txt`)).toBe(Home);
      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test'], desktop.apis);
    });

    it("still handles a pipe that is after an escaped symbol", () => {
      const program = vi.fn();
      addProgram('test', program);
      addTextFile('my notes', 'content');
      run('cat my\\ notes.txt | test');

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'content'], desktop.apis);
    });

    it.each(['test "a | b > c"', "test 'a | b > c'", 'test a\\ \\|\\ b\\ \\>\\ c'])("doesn't handle the symbols in '%s' as a pipe or redirection", (command) => {
      const program = vi.fn();
      addProgram('test', program);

      run(command);

      expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test', 'a | b > c'], desktop.apis);
    });
  });

  it.each(['test >', 'test |'])("doesn't pass the symbol at the end of '%s' to the program", (command) => {
    const program = vi.fn();
    addProgram('test', program);
    run(command);

    expect(program).toHaveBeenCalledExactlyOnceWith(shell, ['test'], desktop.apis);
  });

  it("doesn't run the output of a command when the next command is missing", () => {
    expect(run('pwd | | uwu')).toEqual([]);
  });

  it("handles a command that ends within a quote", () => {
    const program = vi.fn();
    addProgram('test', program);
    run('test "a | b\\');

    expect(program).toHaveBeenCalledOnce();
  });

  describe("output redirection", () => {
    it("writes the output to a new file, without showing it", () => {
      expect(run('pwd > output.txt')).toEqual([]);
      expect(readFile(`${Home}output.txt`)).toBe(Home);

      // The output of the next command should be shown again
      expect(run('pwd')).toEqual([Home]);
    });

    it("writes every line to a file that can be edited", () => {
      addProgram('lines', (shell) => { shell.getTerminal().writeResponseLines(['one', 'two']); });
      run('lines > output.txt');

      expect(readFile(`${Home}output.txt`)).toBe('one\r\ntwo');
      expect(unwrap(desktop.fileSystem.getNode(`${Home}output.txt`))).toMatchObject({ editable: true });
    });

    it("doesn't create a file when there is another symbol instead of a file name", () => {
      const addTextFile = vi.spyOn(desktop.fileSystem, "addTextFile");
      run('pwd > | pwd');

      expect(addTextFile).not.toHaveBeenCalled();
    });

    it("strips the colors from the output", () => {
      run('ls /Users > Documents/output.txt');

      expect(readFile(`${Home}Documents/output.txt`)).toBe('joey');
    });

    it("creates a new file when only the extension differs", () => {
      const file = addTextFile('log', 'content');
      run('pwd > log');

      expect(readFile(`${Home}log`)).toBe(Home);
      expect(file.content).toBe('content');
    });

    it("overwrites the content of an existing file", () => {
      const file = addTextFile('log', 'content');
      run('pwd > log.txt');

      expect(file.content).toBe(Home);
    });

    it.each(['>', '>>'])("keeps the existing content when the file can't be written to with '%s'", (symbol) => {
      const file = addTextFile('log', 'content');
      file.editable = false;

      expect(run(`pwd ${symbol} log.txt`)).toEqual(['output redirection: /Users/joey/log.txt: Permission denied']);
      expect(file.content).toBe('content');
    });

    it("overwrites the content of an existing document", () => {
      const document = desktop.fileSystem.addDocument(getDirectory(Home), 'log', '<p>content</p>', true);
      run('pwd > log.doc');

      expect(document.content).toBe(`<p>${Home}</p>`);
    });

    it("creates the file when appending to a file that doesn't exist", () => {
      expect(run('pwd >> log.txt')).toEqual([]);
      expect(readFile(`${Home}log.txt`)).toBe(Home);
    });

    it("appends the output on a new line", () => {
      const file = addTextFile('log', 'content');
      run('pwd >> log.txt');
      run('pwd>>log.txt');

      expect(file.content).toBe(`content\r\n${Home}\r\n${Home}`);
    });

    it("doesn't add an empty line when the file already ends with a new line", () => {
      const file = addTextFile('log', 'content\n');
      run('pwd >> log.txt');

      expect(file.content).toBe(`content\n${Home}`);
    });

    it("appends the output to an existing document", () => {
      const document = desktop.fileSystem.addDocument(getDirectory(Home), 'log', '<p>content</p>', true);
      run('pwd >> log.doc');

      expect(document.content).toBe(`<p>content</p><p>${Home}</p>`);
    });

    it.each(['pwd >', 'pwd >>'])("shows the output when there is no file given with '%s'", (command) => {
      expect(run(command)).toEqual([Home]);
    });

    it.each([
      ["a directory that doesn't exist", '/unknown/output.txt', 'output redirection: /unknown/: No such file or directory'],
      ["a read-only directory", '/bin/output.txt', 'output redirection: /bin/output.txt: Read-only file system'],
      ["a directory", 'Documents', 'output redirection: Documents: File exists'],
      ["something other than a text file", 'Trash/Cheems.png', 'output redirection: Invalid file or directory it needs to be a text file']
    ])("shows an error when writing to %s", (_, path, error) => {
      expect(run(`pwd > ${path}`)).toEqual([error]);
    });

    it.each(['pwd > "my output.txt"', 'pwd > my\\ output.txt'])("supports a space in the file name with '%s'", (command) => {
      run(command);

      expect(readFile(`${Home}my output.txt`)).toBe(Home);
    });
  });
});
