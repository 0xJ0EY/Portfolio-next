import { describe, expect, it } from "vitest";
import { escapeArgument, parseCommand } from "./CommandEncoding";

describe("parseCommand", () => {
  it.each([
    ["an empty command", "", []],
    ["only spaces", "   ", []],
    ["separate arguments", "mv a.txt b.txt", ["mv", "a.txt", "b.txt"]],
    ["repeated spaces", "  ls   -a  ", ["ls", "-a"]],
    ["double quotes", 'cat "my file.txt"', ["cat", "my file.txt"]],
    ["single quotes", "cat 'my file.txt'", ["cat", "my file.txt"]],
    ["escaped spaces", "cat my\\ file.txt", ["cat", "my file.txt"]],
    ["escaped quotes", 'echo \\"hi\\"', ["echo", '"hi"']],
    ["a trailing backslash", "ls \\", ["ls"]]
  ])("parses %s", (_, command, expected) => {
    expect(parseCommand(command)).toEqual(expected);
  });

  it("keeps the other type of quote within a quoted part", () => {
    expect(parseCommand('echo "it\'s a test"')).toEqual(["echo", "it's a test"]);
    expect(parseCommand("echo 'say \"hi\" twice'")).toEqual(["echo", 'say "hi" twice']);
  });
});

describe("escapeArgument", () => {
  it.each([
    '/Users/joey/readme.txt',
    'my file.txt',
    'two  spaces.txt',
    'it\'s "quoted".txt',
    'a|b>c.txt',
    'back\\slash.txt'
  ])("results in a single argument for %s", (argument) => {
    expect(parseCommand(`open ${escapeArgument(argument)}`)).toEqual(['open', argument]);
  });
});
