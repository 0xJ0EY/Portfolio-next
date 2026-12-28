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
});
