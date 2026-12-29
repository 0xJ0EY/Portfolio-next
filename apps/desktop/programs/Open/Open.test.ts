import { beforeEach, describe, expect, it, MockInstance, vi } from "vitest";
import { Shell } from "@/applications/Terminal/Shell";
import { createShell, TestShell } from "@/test/shell";

describe("open", () => {
  let shell: TestShell;
  let openNewProcess: MockInstance<Shell["openNewProcess"]>;

  beforeEach(() => {
    shell = createShell();
    openNewProcess = vi.spyOn(shell.shell, 'openNewProcess').mockReturnValue();
  });

  it.each([
    ["a relative path", 'Desktop/readme.txt', '/Users/joey/Desktop/readme.txt'],
    ["an absolute path", '/Applications/About.app', '/Applications/About.app'],
    ["a path within the home directory", '~/Desktop/readme.txt', '/Users/joey/Desktop/readme.txt'],
    ["the home directory", '~', '/Users/joey/'],
    ["a directory", 'Documents/', '/Users/joey/Documents/'],
    ["a directory without a trailing slash", 'Documents', '/Users/joey/Documents/'],
    ["an absolute directory without a trailing slash", '/Applications', '/Applications/']
  ])("opens %s", (_, path, expected) => {
    expect(shell.run(`open ${path}`)).toEqual([]);

    expect(openNewProcess).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it.each([
    ['missing.txt', '/Users/joey/missing.txt'],
    ['missing/', '/Users/joey/missing/']
  ])("reports that %s doesn't exist", (path, absolutePath) => {
    expect(shell.run(`open ${path}`)).toEqual([`The file ${absolutePath} does not exist.`]);
    expect(openNewProcess).not.toHaveBeenCalled();
  });

  it("explains its usage without a path", () => {
    expect(shell.run('open')).toEqual([
      'Usage: open filename',
      'Help: Open opens files from a shell.',
      'By default, opens each file using the default application for that file.',
      'If the file is in the form of a URL, the file will be opened as a URL.'
    ]);
    expect(openNewProcess).not.toHaveBeenCalled();
  });
});
