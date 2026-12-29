import { beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { Shell } from "@/applications/Terminal/Shell";
import { createDesktop, TestDesktop } from "@/test/desktop";

describe("touch", () => {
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

    shell.changeDirectory('/Users/joey/Documents/');
  });

  function files(): string[] {
    const directory = unwrap(desktop.fileSystem.getDirectory(shell.getPath()));

    return directory?.children.toArray().map(({ node }) => node.name + node.filenameExtension) ?? [];
  }

  it("creates an empty file", () => {
    shell.process('touch todo.txt');

    expect(files()).toEqual(['libraries.txt', 'todo.txt']);
    expect(unwrap(desktop.fileSystem.getNode('/Users/joey/Documents/todo.txt'))).toMatchObject({ content: '', editable: true });
    expect(writeResponse).not.toHaveBeenCalled();
  });

  it.each(['todo.txt', 'todo', '.todo'])("doesn't create %s twice", (name) => {
    shell.process(`touch ${name}`);
    shell.process(`touch ${name}`);

    expect(files()).toEqual(['libraries.txt', name]);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith(`touch: ${name}: File exists`);
  });

  it("allows the same name with another extension", () => {
    shell.process('touch libraries');
    shell.process('touch libraries.md');

    expect(files()).toEqual(['libraries.txt', 'libraries', 'libraries.md']);
  });

  it("refuses to create a file in a read-only directory", () => {
    shell.process('touch /bin/todo.txt');

    expect(desktop.fileSystem.getNode('/bin/todo.txt').ok).toBe(false);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Read-only file system'));
  });

  it("reports a missing directory", () => {
    shell.process('touch missing/todo.txt');

    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('touch: /Users/joey/Documents/missing/: No such file or directory');
  });

  it("explains its usage without a name", () => {
    shell.process('touch');

    expect(files()).toEqual(['libraries.txt']);
    expect(writeResponse).toHaveBeenCalledExactlyOnceWith('usage: touch file_name');
  });

  it("ignores the root directory", () => {
    shell.process('touch /');

    expect(writeResponse).not.toHaveBeenCalled();
  });
});
