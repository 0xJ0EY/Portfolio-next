import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import type { FileSystemDirectory } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { AutocompleteResult } from "./Autocomplete";
import { Shell } from "./Shell";

describe("autocomplete", () => {
  let desktop: TestDesktop;
  let shell: Shell;

  beforeEach(() => {
    desktop = createDesktop();
    shell = new Shell({
      clear: vi.fn(),
      refreshPrompt: vi.fn(),
      writeResponse: vi.fn(),
      writeResponseLines: vi.fn(),
      resetResponseLines: vi.fn(),
      getResponseLines: () => [],
      enableOutput: vi.fn(),
      disableOutput: vi.fn()
    }, desktop.manager, desktop.apis);
  });

  function getDirectory(path: string): FileSystemDirectory {
    const directory = unwrap(desktop.fileSystem.getDirectory(path));
    if (!directory) { throw new Error(`${path} is missing`); }

    return directory;
  }

  function addTextFile(name: string): void {
    desktop.fileSystem.addTextFile(getDirectory('/Users/joey/'), name, '', true);
  }

  function names(result: AutocompleteResult): string[] {
    return result.options.map(option => option.name);
  }

  it.each([
    ["a program", 'pw', 'pwd '],
    ["a builtin command", 'cle', 'clear '],
    ["a program after a space", ' pw', ' pwd '],
    ["a command after a pipe", 'pwd | uw', 'pwd | uwu '],
    ["a command directly after a pipe", 'pwd |uw', 'pwd |uwu '],
    ["a directory", 'cd Doc', 'cd Documents/'],
    ["a directory, ignoring the case", 'cd doc', 'cd Documents/'],
    ["an absolute path", 'ls /Us', 'ls /Users/'],
    ["a path within the home directory", 'ls ~/Doc', 'ls ~/Documents/'],
    ["a nested file", 'cat Documents/lib', 'cat Documents/libraries.txt '],
    ["a path with a quoted part", 'cat "Documents"/lib', 'cat Documents/libraries.txt '],
    ["a path after a quoted argument", 'cat "my file" Doc', 'cat "my file" Documents/'],
    ["a path that ends with an escape character", 'cd Doc\\', 'cd Documents/'],
    ["the file after a redirection", 'pwd > Doc', 'pwd > Documents/'],
    ["the file directly after a redirection", 'pwd >Doc', 'pwd >Documents/'],
    ["the file after an appending redirection", 'pwd >> Doc', 'pwd >> Documents/']
  ])("completes %s", (_, input, expected) => {
    expect(shell.autocomplete(input)).toEqual({ input: expected, options: [] });
  });

  it("lists the options when there are multiple matches", () => {
    const commands = shell.autocomplete('c');
    expect(commands.input).toBe('c');
    expect(names(commands)).toEqual(['cat', 'cd', 'clear']);

    const directories = shell.autocomplete('cd D');
    expect(directories.input).toBe('cd D');
    expect(names(directories).sort()).toEqual(['Desktop', 'Documents']);
    expect(directories.options.every(option => option.isDirectory)).toBe(true);
  });

  it("completes the part that multiple matches have in common", () => {
    addTextFile('notes-a');
    addTextFile('notes-b');

    expect(shell.autocomplete('cat no')).toEqual({ input: 'cat notes-', options: [] });
  });

  it.each([
    ['notes-long', 'notes'],
    ['notes', 'notes-long']
  ])("completes until the end of the shortest match, with %s and %s", (first, second) => {
    const home = getDirectory('/Users/joey/');
    desktop.fileSystem.addDirectory(home, first, true, true);
    desktop.fileSystem.addDirectory(home, second, true, true);

    expect(shell.autocomplete('cd no')).toEqual({ input: 'cd notes', options: [] });
  });

  it("only sees the programs within /bin as a command", () => {
    desktop.fileSystem.addTextFile(getDirectory('/bin'), 'unknown', '', true);

    expect(shell.autocomplete('unk')).toEqual({ input: 'unk', options: [] });
  });

  it("escapes special characters", () => {
    addTextFile('my notes');

    expect(shell.autocomplete('cat my').input).toBe('cat my\\ notes.txt ');
    expect(shell.autocomplete('cat my\\ n').input).toBe('cat my\\ notes.txt ');
    expect(shell.autocomplete('cat "my n').input).toBe('cat my\\ notes.txt ');

    addTextFile('other new notes');
    expect(shell.autocomplete('cat other\\ new\\ n').input).toBe('cat other\\ new\\ notes.txt ');
  });

  it.each(['unknown', 'cat unknown', 'cat /unknown/file'])("leaves '%s' unchanged, as nothing matches", (input) => {
    expect(shell.autocomplete(input)).toEqual({ input, options: [] });
  });
});
