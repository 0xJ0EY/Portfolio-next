import { Ok } from "result";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PRNG } from "@/data/PRNG";
import { createShell } from "@/test/shell";
import { uwuConfig } from "./Uwufier";

// The transformations depend on chance, higher values enable more of them
const OnlyReplaceWords = 0;
const Nyaify = 0.12;
const NyaifyAndEmojify = 0.2;
const Everything = 0.8;

function uwufy(text: string, chance: number): string {
  vi.spyOn(PRNG.prototype, "random").mockImplementation((min = 0, max = 1) => Ok(min + chance * (max - min)));

  const { shell } = createShell();
  const writeResponse = vi.spyOn(shell.getTerminal(), "writeResponse");

  // Skips the parsing of the command, as this also handles the whitespace
  uwuConfig.program(shell, ["uwu", ...text.split(" ")]);

  expect(writeResponse).toHaveBeenCalledOnce();

  return writeResponse.mock.calls[0][0];
}

describe("uwu", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the same result for the same text", () => {
    const { run } = createShell();
    const command = "uwu Hello world, this is a really long sentence! Will it change?";
    const [result] = run(command);

    expect(run(command)).toEqual([result]);
    expect(command).not.toContain(result);
  });

  it.each([
    ["small", "smol"],
    ["Small", "Smol"],
    ["SMALL", "SMOL"],
    ["SMALLER", "SMOLER"],
    ["smaller", "smoler"],
    ["somewhat", "somenani"],
    ["someWhat", "someNani"],
    ["wHAt", "nani"],
    ["one cute cat", "one kawaii~ cat"],
    ["hello there", "hello there"]
  ])("replaces the words in '%s'", (text, expected) => {
    expect(uwufy(text, OnlyReplaceWords)).toBe(expected);
  });

  it.each([
    ["really Large", "weawwy Wawge"],
    ["RIGHT", "WIGHT"],
    ["naruhodo", "nyawuhodo"],
    ["Nice NO", "Nyice NYO"],
    ["dove", "duv"]
  ])("changes the letters in '%s'", (text, expected) => {
    expect(uwufy(text, Nyaify)).toBe(expected);
  });

  it("doesn't change the letters of a word that has been replaced", () => {
    expect(uwufy("small letter", Nyaify)).toBe("smol wettew");
  });

  it.each([
    ["hey", "h-hey"],
    ["Hey", "H-hey"],
    ["HEY", "H-HEY"],
    ["a z A Z", "a-a z-z A-A Z-Z"],
    ["it's  me", "i-it's  m-me"],
    ["1st @a [a `a {a", "1st @a [a `a {a"]
  ])("stutters on the letters in '%s'", (text, expected) => {
    expect(uwufy(text, Everything)).toBe(expected);
  });

  it("only stutters above its threshold", () => {
    expect(uwufy("hey", 0.75)).toBe("hey");
  });

  it.each(["hey.", "hey,", "hey?", "hey!", "."])("adds an emoji after the punctuation of '%s'", (text) => {
    expect(uwufy(text, NyaifyAndEmojify)).toBe(`${text} >w<`);
  });

  it.each(["hey", "hey?!", "he.y", "", "hey  you"])("doesn't add an emoji to '%s'", (text) => {
    expect(uwufy(text, NyaifyAndEmojify)).toBe(text);
  });

  it("only adds an emoji above its threshold", () => {
    expect(uwufy("hey.", Nyaify)).toBe("hey.");
  });

  it("adds the emoji before a new line", () => {
    expect(uwufy("hey.\n you", NyaifyAndEmojify)).toBe("hey. >w<\r\n you");
  });
});
