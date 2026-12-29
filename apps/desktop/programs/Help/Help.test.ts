import { describe, expect, it } from "vitest";
import { createShell } from "@/test/shell";

// These are handled by the shell itself, instead of a program in /bin
const BuiltInCommands = ['clear', 'ps'];

describe("help", () => {
  it("starts with a title, and ends with the features of the shell", () => {
    const lines = createShell().run('help');

    expect(lines[0]).toBe('Available commands:');
    expect(lines[lines.length - 1]).toBe('This shell supports pipes (|) and output redirection (>, >>)');
  });

  it("lists every program that is available", () => {
    const { desktop, run } = createShell();
    const directory = desktop.fileSystem.getDirectory('/bin/');
    if (!directory.ok) { throw directory.value; }

    const programs = directory.value.children.toArray().map(entry => entry.node.name);
    const commands = run('help').slice(1, -1).map(line => line.trim().split(' ')[0]);

    expect(commands.sort()).toEqual([...programs, ...BuiltInCommands].sort());
  });

  it("lists commands that exist, with their descriptions aligned", () => {
    const { exists, run } = createShell();
    const commands = run('help').slice(1, -1);

    expect(commands.length).toBeGreaterThan(0);

    for (const line of commands) {
      const name = line.slice(0, 12).trim();

      expect(line).toMatch(/^ {2}\S/);
      expect(line.slice(11)).toMatch(/^ \S.*\.$/);
      expect(BuiltInCommands.includes(name) || exists(`/bin/${name}`), `${name} exists`).toBe(true);
    }
  });
});
