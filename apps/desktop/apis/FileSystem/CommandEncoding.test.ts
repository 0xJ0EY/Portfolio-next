import { describe, expect, it } from "vitest";
import { DoubleQuote, escapeArgument, findEndOfQuote, parseCommand, SingleQuote } from "./CommandEncoding";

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

  it.each([
    ['echo "abc', ["echo", "abc"]],
    ["echo 'my file", ["echo", "my file"]],
    ['echo "abc\\"', ["echo", 'abc\\"']],
    ['echo "abc\\', ["echo", 'abc\\']],
    ['echo "', ["echo"]]
  ])("keeps everything after a quote that isn't closed: %s", (command, expected) => {
    expect(parseCommand(command)).toEqual(expected);
  });

  it("continues after a quoted part", () => {
    expect(parseCommand('mv "my file.txt" \'your file.txt\' other')).toEqual(["mv", "my file.txt", "your file.txt", "other"]);
  });

  it("keeps the quotes when these are in the middle of an argument", () => {
    expect(parseCommand('name="my file" other')).toEqual(['name="my file"', "other"]);
  });
});

describe("findEndOfQuote", () => {
  it.each([
    ["the matching quote", '"one" two', DoubleQuote, '"one"'],
    ["the first matching quote", "'one' 'two'", SingleQuote, "'one'"],
    ["a quote after an escaped quote", '"one \\" two" three', DoubleQuote, '"one \\" two"'],
    ["a quote after another type of quote", `"it's" 'two'`, DoubleQuote, `"it's"`],
    ["the command when the quote isn't closed", '"one two', DoubleQuote, '"one two']
  ] as const)("ends after %s", (_, command, quote, expected) => {
    expect(command.slice(0, findEndOfQuote(command, 0, quote))).toBe(expected);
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
