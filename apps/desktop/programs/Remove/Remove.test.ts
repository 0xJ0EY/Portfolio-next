import { beforeEach, describe, expect, it } from "vitest";
import { createShell, TestShell } from "@/test/shell";

describe("rm", () => {
  let shell: TestShell;

  beforeEach(() => {
    shell = createShell();
    shell.run('touch todo.txt');
    shell.run('mkdir empty');
    shell.run('mkdir -p projects/web');
  });

  it.each(['rm todo.txt', 'rm -r todo.txt', 'rm -d todo.txt'])("removes a file with '%s'", (command) => {
    expect(shell.run(command)).toEqual([]);
    expect(shell.exists('todo.txt')).toBe(false);
  });

  it.each(['empty', 'empty/'])("requires a flag to remove the directory %s", (path) => {
    expect(shell.run(`rm ${path}`)).toEqual([`rm: ${path}: is a directory`]);
    expect(shell.run(`rm -f ${path}`)).toEqual([`rm: ${path}: is a directory`]);
    expect(shell.exists('empty/')).toBe(true);

    expect(shell.run(`rm -d ${path}`)).toEqual([]);
    expect(shell.exists('empty/')).toBe(false);
  });

  it("only removes the content of a directory recursively", () => {
    expect(shell.run('rm -d projects')).toEqual(['rm: projects: Directory not empty']);
    expect(shell.exists('projects/web/')).toBe(true);

    expect(shell.run('rm -r projects')).toEqual([]);
    expect(shell.exists('projects/web/')).toBe(false);
    expect(shell.exists('projects/')).toBe(false);
  });

  it("accepts multiple flags at once", () => {
    expect(shell.run('rm -fr projects')).toEqual([]);
    expect(shell.exists('projects/')).toBe(false);
  });

  it("refuses to remove the root directory", () => {
    expect(shell.run('rm -r /')).toEqual(["Moginistrator: I can't let you do that, kupo!"]);
    expect(shell.exists('todo.txt')).toBe(true);
  });

  it.each(['/bin/ls', '/Users/joey/Documents'])("refuses to remove %s, as it can't be edited", (path) => {
    expect(shell.run(`rm -r ${path}`)).toEqual([`rm: ${path}: Insufficient permissions to remove`]);
    expect(shell.exists(path === '/bin/ls' ? path : `${path}/`)).toBe(true);
  });

  it.each(['missing', 'missing/'])("reports that %s doesn't exist", (path) => {
    expect(shell.run(`rm ${path}`)).toEqual([`rm: ${path}: No such file or directory`]);
  });

  it.each(['rm', 'rm -r'])("explains its usage for '%s'", (command) => {
    expect(shell.run(command)).toEqual(['usage: rm [-dr] file']);
  });
});
