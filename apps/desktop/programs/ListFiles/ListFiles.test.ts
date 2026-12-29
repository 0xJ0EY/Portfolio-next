import { blueBright } from "ansi-colors";
import { describe, expect, it } from "vitest";
import { createShell } from "@/test/shell";

describe("ls", () => {
  it("lists the current directory, and only highlights the directories", () => {
    const { runRaw } = createShell();
    runRaw('touch todo.txt');

    expect(runRaw('ls').sort()).toEqual([
      blueBright('Desktop'),
      blueBright('Documents'),
      blueBright('Projects'),
      blueBright('Trash'),
      'todo.txt'
    ].sort());
  });

  it("lists another directory", () => {
    expect(createShell().run('ls Documents')).toEqual(['libraries.txt']);
  });

  it("reports a missing directory", () => {
    expect(createShell().run('ls missing')).toEqual(['ls: missing: No such file or directory']);
  });
});
