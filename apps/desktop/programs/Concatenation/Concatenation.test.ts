import { describe, expect, it } from "vitest";
import { createShell } from "@/test/shell";

describe("cat", () => {
  it("prints every line of a text file", () => {
    const { desktop, run } = createShell();
    const home = desktop.fileSystem.getDirectory('/Users/joey/');
    if (!home.ok) { throw home.value; }

    desktop.fileSystem.addTextFile(home.value, 'todo', 'first\nsecond\n\nlast', true);

    expect(run('cat todo.txt')).toEqual(['first', 'second', '', 'last']);
  });

  it.each([
    ['Documents/', 'cat: Documents/: Is a directory'],
    ['Trash/Cheems.png', 'cat: Trash/Cheems.png: Is an image'],
    ['/Applications/Finder.app', 'cat: /Applications/Finder.app: Is an application'],
    ['Desktop/Doom', 'cat: Desktop/Doom: Is a hyperlink'],
    ['/bin/ls', 'cat: /bin/ls: Is a program'],
    ['missing.txt', 'cat: no such file or directory: missing.txt']
  ])("reports that it can't print %s", (path, expected) => {
    expect(createShell().run(`cat ${path}`)).toEqual([expected]);
  });

  it("prints nothing without a path", () => {
    expect(createShell().run('cat')).toEqual([]);
  });
});
