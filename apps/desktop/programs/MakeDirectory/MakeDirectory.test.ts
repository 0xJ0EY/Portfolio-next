import { beforeEach, describe, expect, it } from "vitest";
import { createShell, TestShell } from "@/test/shell";

describe("mkdir", () => {
  let shell: TestShell;

  beforeEach(() => {
    shell = createShell();
  });

  it("creates a directory that can be edited", () => {
    expect(shell.run('mkdir projects')).toEqual([]);

    const directory = shell.desktop.fileSystem.getDirectory('/Users/joey/projects/');

    expect(directory.value).toMatchObject({ name: 'projects', editable: true, editableContent: true });
  });

  it("creates a directory within another directory", () => {
    expect(shell.run('mkdir Documents/projects')).toEqual([]);

    expect(shell.exists('Documents/projects/')).toBe(true);
    expect(shell.exists('projects/')).toBe(false);
  });

  it.each(['mkdir Documents', 'mkdir -p Documents'])("refuses a name that already exists with '%s'", (command) => {
    expect(shell.run(command)).toEqual(['mkdir: Documents: File exists']);
  });

  it("refuses to create a directory in a read-only directory", () => {
    expect(shell.run('mkdir /bin/projects')).toEqual([expect.stringContaining('Read-only file system')]);
    expect(shell.exists('/bin/projects/')).toBe(false);
  });

  it("only creates the parents when asked to", () => {
    expect(shell.run('mkdir projects/web/src')).toEqual(['mkdir: /Users/joey/projects/web/: No such file or directory']);
    expect(shell.exists('projects/')).toBe(false);

    expect(shell.run('mkdir -p projects/web/src')).toEqual([]);
    expect(shell.exists('projects/web/src/')).toBe(true);
  });

  it("keeps the content of parents that already exist", () => {
    expect(shell.run('mkdir -p Documents/projects')).toEqual([]);

    expect(shell.exists('Documents/projects/')).toBe(true);
    expect(shell.exists('Documents/libraries.txt')).toBe(true);
  });

  it("stops at the first parent that can't be created", () => {
    expect(shell.run('mkdir -p /bin/projects/web')).toEqual([expect.stringContaining('Read-only file system')]);

    expect(shell.exists('/bin/projects/')).toBe(false);
  });

  it.each(['mkdir', 'mkdir -p'])("explains its usage for '%s'", (command) => {
    expect(shell.run(command)).toEqual(['usage: mkdir [-p] directory_name']);
  });

  it.each(['mkdir /', 'mkdir -p /'])("ignores '%s'", (command) => {
    expect(shell.run(command)).toEqual([]);
  });
});
