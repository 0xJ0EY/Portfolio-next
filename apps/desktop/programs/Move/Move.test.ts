import { beforeEach, describe, expect, it, vi } from "vitest";
import { Shell } from "@/applications/Terminal/Shell";
import { createDesktop, TestDesktop } from "@/test/desktop";

describe("mv", () => {
  const writeResponse = vi.fn();

  let desktop: TestDesktop;
  let shell: Shell;

  beforeEach(() => {
    writeResponse.mockReset();

    desktop = createDesktop();
    shell = new Shell({
      clear: vi.fn(),
      refreshPrompt: vi.fn(),
      writeResponse,
      writeResponseLines: vi.fn(),
      resetResponseLines: vi.fn(),
      getResponseLines: () => [],
      enableOutput: vi.fn(),
      disableOutput: vi.fn()
    }, desktop.manager, desktop.apis);
  });

  function exists(path: string): boolean {
    return desktop.fileSystem.getNode(`/Users/joey/${path}`).ok;
  }

  it("moves a file to another directory", () => {
    shell.process('touch todo.txt');
    shell.process('mv todo.txt Documents');

    expect(exists('todo.txt')).toBe(false);
    expect(exists('Documents/todo.txt')).toBe(true);
    expect(writeResponse).not.toHaveBeenCalled();
  });

  it("refuses to move a file to a name that already exists", () => {
    shell.process('touch libraries.txt');
    shell.process('mv libraries.txt Documents');

    expect(exists('libraries.txt')).toBe(true);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('mv: Documents/libraries.txt: already exists');
  });

  it("refuses the move when the name exists with the extension that the file keeps", () => {
    shell.process('touch todo.txt');
    // The extension of a file can't be changed, so this would also result in libraries.txt
    shell.process('mv todo.txt Documents/libraries.md');

    expect(exists('todo.txt')).toBe(true);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('mv: rename todo.txt to Documents/libraries.md: Duplicate filename');
  });

  it.each(['mv projects Documents', 'mv projects/ Documents/'])("moves a directory with '%s'", (command) => {
    shell.process('mkdir projects');
    shell.process(command);

    expect(exists('projects/')).toBe(false);
    expect(exists('Documents/projects/')).toBe(true);
    expect(writeResponse).not.toHaveBeenCalled();
  });

  it.each([
    ['todo', 'notes', 'notes'],
    ['todo.txt', 'notes.txt', 'notes.txt'],
    ['my.todo.txt', 'my.notes.txt', 'my.notes.txt'],
    ['todo.txt', 'Documents/notes.txt', 'Documents/notes.txt']
  ])("renames %s to %s", (source, target, expected) => {
    shell.process(`touch ${source}`);
    shell.process(`mv ${source} ${target}`);

    expect(exists(source)).toBe(false);
    expect(exists(expected)).toBe(true);
    expect(writeResponse).not.toHaveBeenCalled();
  });

  it("refuses to move a directory to a name that already exists", () => {
    shell.process('mkdir projects');
    shell.process('mkdir Documents/projects');
    shell.process('mv projects Documents/');

    expect(exists('projects/')).toBe(true);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('mv: Documents/projects/: already exists');
  });

  it.each([
    ['missing.txt', 'Documents', 'mv: rename missing.txt to Documents/missing.txt: No such file or directory'],
    ['Desktop/readme.txt', 'missing/readme.txt', 'mv: rename Desktop/readme.txt to missing/readme.txt: No such file or directory'],
    ['/bin/ls', 'Documents', 'mv: /bin/ls: Read-only file'],
    ['Desktop/readme.txt', '/bin', 'mv: /bin/readme.txt: Read-only file system']
  ])("refuses to move %s to %s", (source, target, message) => {
    shell.process(`mv ${source} ${target}`);

    expect(exists('Desktop/readme.txt')).toBe(true);
    expect(desktop.fileSystem.getNode('/bin/ls').ok).toBe(true);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith(message);
  });

  it.each(['mv', 'mv todo.txt'])("explains its usage for '%s'", (command) => {
    shell.process('touch todo.txt');
    shell.process(command);

    expect(exists('todo.txt')).toBe(true);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('usage: mv source target');
  });
});
