import { describe, expect, it } from "vitest";
import { getFileNameParts, getParameters } from "./Programs";

describe("getParameters", () => {
  it.each([
    [[], []],
    [["uwu"], []],
    [["uwu", "hello"], ["hello"]],
    [["uwu", "hello", "world"], ["hello", "world"]]
  ])("removes the name of the program from %j", (args, expected) => {
    expect(getParameters(args)).toEqual(expected);
  });
});

describe("getFileNameParts", () => {
  it.each([
    ["readme", "readme", ""],
    ["readme.txt", "readme", ".txt"],
    ["archive.tar.gz", "archive.tar", ".gz"],
    [".gitignore", "", ".gitignore"],
    ["/Users/joey/readme.txt", "readme", ".txt"]
  ])("splits %s", (input, base, extension) => {
    expect(getFileNameParts(input)).toEqual({ base, extension });
  });
});
