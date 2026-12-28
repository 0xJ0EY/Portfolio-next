import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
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

  function addTextFile(name: string): void {
    const home = unwrap(desktop.fileSystem.getDirectory('/Users/joey/'));
    if (!home) { throw new Error("The home directory is missing"); }

    desktop.fileSystem.addTextFile(home, name, '', true);
  }

  function names(result: AutocompleteResult): string[] {
    return result.options.map(option => option.name);
  }

  it.each([
    ["a program", 'pw', 'pwd '],
    ["a builtin command", 'cle', 'clear '],
    ["a command after a pipe", 'pwd | uw', 'pwd | uwu '],
    ["a directory", 'cd Doc', 'cd Documents/'],
    ["a directory, ignoring the case", 'cd doc', 'cd Documents/'],
    ["an absolute path", 'ls /Us', 'ls /Users/'],
    ["a path within the home directory", 'ls ~/Doc', 'ls ~/Documents/'],
    ["a nested file", 'cat Documents/lib', 'cat Documents/libraries.txt '],
    ["the file after a redirection", 'pwd > Doc', 'pwd > Documents/'],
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

  it("escapes special characters", () => {
    addTextFile('my notes');

    expect(shell.autocomplete('cat my').input).toBe('cat my\\ notes.txt ');
    expect(shell.autocomplete('cat my\\ n').input).toBe('cat my\\ notes.txt ');
    expect(shell.autocomplete('cat "my n').input).toBe('cat my\\ notes.txt ');
  });

  it.each(['unknown', 'cat unknown', 'cat /unknown/file'])("leaves '%s' unchanged, as nothing matches", (input) => {
    expect(shell.autocomplete(input)).toEqual({ input, options: [] });
  });
});
