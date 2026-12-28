import { describe, expect, it } from "vitest";
import { parseCommand } from "./CommandEncoding";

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

  // FIXME: Known bug, any type of quote ends the quoted part. Replace it.fails with it once fixed.
  it.fails("keeps an apostrophe within double quotes", () => {
    expect(parseCommand('echo "it\'s a test"')).toEqual(["echo", "it's a test"]);
  });
});
