import { beforeEach, describe, expect, it } from "vitest";
import { FileSystem, FileSystemDirectory } from "./FileSystem";
import { constructPath, generateUniqueNameForDirectory, isUniqueFile, pathLastEntry, pathParts, pathPop } from "./util";

describe("path utilities", () => {
  it("splits a path into its parts", () => {
    expect(pathParts("/Users/joey/")).toEqual(["Users", "joey"]);
    expect(pathParts("/")).toEqual(["/"]);
  });

  it.each([
    ["/Users/joey/readme.txt", "/Users/joey/"],
    ["/Users/joey/", "/Users/"],
    ["/Users/", "/"],
    ["/", "/"]
  ])("pops the last entry of %s", (path, expected) => {
    expect(pathPop(path)).toBe(expected);
  });

  it("returns the last entry of a path", () => {
    expect(pathLastEntry("/Users/joey/readme.txt")).toBe("readme.txt");
    expect(pathLastEntry("/Users/joey/")).toBe("joey");
  });
});

describe("directory utilities", () => {
  let fs: FileSystem;
  let directory: FileSystemDirectory;

  beforeEach(() => {
    fs = new FileSystem();
    const root = fs.getNode("/").value as FileSystemDirectory;
    directory = fs.addDirectory(root, "docs", true, true);
  });

  it("constructs the path of a node", () => {
    const file = fs.addTextFile(directory, "readme", "", true);

    expect(constructPath(file)).toBe("/docs/readme.txt");
    expect(constructPath(directory)).toBe("/docs/");
  });

  it("checks if a name is unique within the directory", () => {
    fs.addTextFile(directory, "readme", "", true);

    expect(isUniqueFile(directory, "readme.txt")).toBe(false);
    expect(isUniqueFile(directory, "readme")).toBe(true);
    expect(isUniqueFile(directory, "readme.md")).toBe(true);
    expect(isUniqueFile(directory, "")).toBe(false);
  });

  it("numbers a name that is already taken", () => {
    expect(generateUniqueNameForDirectory(directory, "untitled")).toBe("untitled");

    fs.addDirectory(directory, "untitled", true, true);
    expect(generateUniqueNameForDirectory(directory, "untitled")).toBe("untitled 2");

    fs.addDirectory(directory, "untitled 2", true, true);
    expect(generateUniqueNameForDirectory(directory, "untitled")).toBe("untitled 3");
  });
});
