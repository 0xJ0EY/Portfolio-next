import { beforeEach, describe, expect, it, vi } from "vitest";
import { IconHeight, IconWidth } from "@/components/Icons/FolderIcon";
import {
  calculateNodePosition,
  createBaseFileSystem,
  DirectoryContent,
  DirectorySettings,
  FileSystem,
  FileSystemDirectory,
  getAbsolutePath
} from "./FileSystem";

describe("getAbsolutePath", () => {
  it.each([
    ["/", "/"],
    ["/Users/joey", "/Users/joey"],
    ["/Users//joey/", "/Users/joey/"],
    ["/Users/./joey", "/Users/joey"],
    ["/Users/joey/../other", "/Users/other"],
    ["/Users/joey/.", "/Users/joey/"],
    ["/../..", "/"]
  ])("resolves %s to %s", (path, expected) => {
    expect(getAbsolutePath(path)).toBe(expected);
  });

  it("can append a slash for directories", () => {
    expect(getAbsolutePath("/Users/joey", true)).toBe("/Users/joey/");
  });
});

describe("calculateNodePosition", () => {
  const settings: DirectorySettings = {
    alwaysOpenAsIconView: false,
    sortBy: null,
    sortDirection: "horizontal",
    sortOrigin: "top-left"
  };

  // Fits two columns and two rows
  const content: DirectoryContent = {
    view: "icons",
    width: IconWidth * 2,
    height: IconHeight * 2,
    overflowBehavior: "overflow"
  };

  const topLeft = { x: 0, y: 0 };
  const topRight = { x: IconWidth, y: 0 };
  const bottomLeft = { x: 0, y: IconHeight };
  const bottomRight = { x: IconWidth, y: IconHeight };

  it("fills the rows first when sorting horizontally", () => {
    expect(calculateNodePosition(settings, content, [])).toEqual(topLeft);
    expect(calculateNodePosition(settings, content, [topLeft])).toEqual(topRight);
  });

  it("fills the columns first when sorting vertically", () => {
    expect(calculateNodePosition({ ...settings, sortDirection: "vertical" }, content, [topLeft])).toEqual(bottomLeft);
  });

  it("can start in the top right", () => {
    expect(calculateNodePosition({ ...settings, sortOrigin: "top-right" }, content, [])).toEqual(topRight);
  });

  it("reuses a gap between the other nodes", () => {
    expect(calculateNodePosition(settings, content, [topLeft, bottomLeft, bottomRight])).toEqual(topRight);
  });

  it("handles a full directory according to its overflow behavior", () => {
    const others = [topLeft, topRight, bottomLeft, bottomRight];

    expect(calculateNodePosition(settings, content, others)).toEqual({ x: 0, y: IconHeight * 2 });
    expect(calculateNodePosition(settings, { ...content, overflowBehavior: "overlay" }, others)).toEqual(topLeft);
  });
});

describe("FileSystem", () => {
  let fs: FileSystem;
  let source: FileSystemDirectory;
  let target: FileSystemDirectory;

  beforeEach(() => {
    fs = new FileSystem();
    const root = fs.getNode("/").value as FileSystemDirectory;

    source = fs.addDirectory(root, "source", true, true);
    target = fs.addDirectory(root, "target", true, true);
  });

  function namesIn(directory: FileSystemDirectory): string[] {
    return directory.children.toArray().map((entry) => entry.node.name);
  }

  describe("lookup", () => {
    it("finds nodes by their path", () => {
      const file = fs.addTextFile(source, "readme", "Hello", true);

      expect(fs.getNode("/source/readme.txt").value).toBe(file);
      expect(fs.getNode("/target/../source/readme.txt").value).toBe(file);
      expect(fs.getNode("/source/missing.txt").ok).toBe(false);
    });

    it("finds directories with and without a trailing slash", () => {
      expect(fs.getDirectory("/source").value).toBe(source);
      expect(fs.getDirectory("/source/").value).toBe(source);
    });

    it("returns an error when the node is of another kind", () => {
      fs.addTextFile(source, "readme", "", true);

      expect(fs.getImage("/source/readme.txt").ok).toBe(false);
      expect(fs.getApplication("/source/readme.txt").ok).toBe(false);
    });
  });

  describe("renameNode", () => {
    it("updates the path of the node and its descendants", () => {
      const nested = fs.addDirectory(source, "nested", true, true);
      const file = fs.addTextFile(nested, "readme", "", true);

      expect(fs.renameNode(source, "renamed").ok).toBe(true);

      expect(fs.getNode("/renamed/nested/readme.txt").value).toBe(file);
      expect(fs.getNode("/source/nested/readme.txt").ok).toBe(false);
    });

    it.each([["a duplicate", "target"], ["an empty", ""]])("rejects %s name", (_, name) => {
      expect(fs.renameNode(source, name).ok).toBe(false);
      expect(source.name).toBe("source");
    });

    it("only rejects a file name when the extension is the same as well", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      fs.addTextFile(source, "notes", "", true);
      fs.addTextFile(source, "todo", "", true, ".md");

      expect(fs.renameNode(file, "notes").ok).toBe(false);
      expect(fs.renameNode(file, "todo").ok).toBe(true);
      expect(fs.getNode("/source/todo.txt").value).toBe(file);
    });
  });

  describe("moveNode", () => {
    it("moves the node to the other directory", () => {
      const file = fs.addTextFile(source, "readme", "", true);

      expect(fs.moveNode(file, target).ok).toBe(true);

      expect(file.parent).toBe(target);
      expect(namesIn(source)).toEqual([]);
      expect(namesIn(target)).toEqual(["readme"]);
      expect(fs.getNode("/target/readme.txt").value).toBe(file);
      expect(fs.getNode("/source/readme.txt").ok).toBe(false);
    });

    it("rejects moving a directory into itself or one of its descendants", () => {
      const nested = fs.addDirectory(source, "nested", true, true);

      expect(fs.moveNode(source, source).ok).toBe(false);
      expect(fs.moveNode(source, nested).ok).toBe(false);
    });

    it("rejects nodes and directories that can't be edited", () => {
      const lockedFile = fs.addTextFile(source, "locked", "", false);
      const file = fs.addTextFile(source, "readme", "", true);
      const lockedDirectory = fs.addDirectory(target, "locked", false, false);

      expect(fs.moveNode(lockedFile, target).ok).toBe(false);
      expect(fs.moveNode(file, lockedDirectory).ok).toBe(false);
      expect(namesIn(source)).toEqual(["locked", "readme"]);
    });

    it("rejects a name that already exists in the other directory", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      const existing = fs.addTextFile(target, "readme", "", true);

      expect(fs.moveNode(file, target).ok).toBe(false);

      expect(fs.getNode("/source/readme.txt").value).toBe(file);
      expect(fs.getNode("/target/readme.txt").value).toBe(existing);
      expect(namesIn(target)).toEqual(["readme"]);
    });

    it("allows moving a node within the same directory", () => {
      const file = fs.addTextFile(source, "readme", "", true);

      expect(fs.moveNode(file, source).ok).toBe(true);
      expect(namesIn(source)).toEqual(["readme"]);
    });
  });

  describe("moving to the trash", () => {
    const Home = "/Users/joey/";

    let trash: FileSystemDirectory;
    let home: FileSystemDirectory;

    beforeEach(() => {
      fs = createBaseFileSystem();
      home = fs.getDirectory(Home).value as FileSystemDirectory;
      trash = fs.getDirectory(`${Home}Trash/`).value as FileSystemDirectory;
    });

    it("keeps the name when it is available", () => {
      const file = fs.addTextFile(home, "Cheems", "", true);

      expect(fs.moveNode(file, trash).ok).toBe(true);
      expect(fs.getNode(`${Home}Trash/Cheems.txt`).value).toBe(file);
    });

    it("numbers files with a name that already exists", () => {
      const files = [1, 2, 3].map(() => {
        const file = fs.addTextFile(home, "todo", "", true);
        expect(fs.moveNode(file, trash).ok).toBe(true);

        return file;
      });

      expect(files.map(file => file.name)).toEqual(["todo", "todo 2", "todo 3"]);
      expect(fs.getNode(`${Home}Trash/todo.txt`).value).toBe(files[0]);
      expect(fs.getNode(`${Home}Trash/todo 2.txt`).value).toBe(files[1]);
      expect(fs.getNode(`${Home}Trash/todo 3.txt`).value).toBe(files[2]);
      expect(fs.getNode(`${Home}todo.txt`).ok).toBe(false);
    });

    it("numbers directories, and keeps their content reachable", () => {
      fs.addDirectory(trash, "projects", true, true);
      const directory = fs.addDirectory(home, "projects", true, true);
      const file = fs.addTextFile(directory, "readme", "", true);

      expect(fs.moveNode(directory, trash).ok).toBe(true);
      expect(fs.getNode(`${Home}Trash/projects 2/readme.txt`).value).toBe(file);
    });

    it("doesn't number a file that is moved within the trash", () => {
      const file = fs.addTextFile(trash, "todo", "", true);

      expect(fs.moveNode(file, trash).ok).toBe(true);
      expect(file.name).toBe("todo");
    });
  });

  it("rejects renaming and moving a node to a name that already exists", () => {
    const file = fs.addTextFile(source, "readme", "", true);
    const existing = fs.addTextFile(target, "notes", "", true);

    expect(fs.renameAndMove(file, "notes", target).ok).toBe(false);

    expect(fs.getNode("/source/readme.txt").value).toBe(file);
    expect(fs.getNode("/target/notes.txt").value).toBe(existing);

    // Its own name isn't a duplicate
    expect(fs.renameAndMove(file, "readme", source).ok).toBe(true);
  });

  it("renames and moves a node at once", () => {
    const file = fs.addTextFile(source, "readme", "", true);

    expect(fs.renameAndMove(file, "notes", target).ok).toBe(true);

    expect(fs.getNode("/target/notes.txt").value).toBe(file);
    expect(fs.getNode("/source/readme.txt").ok).toBe(false);
  });

  describe("deleteNode", () => {
    it("deletes the node and its descendants", () => {
      const file = fs.addTextFile(source, "readme", "", true);

      fs.deleteNode(source);

      expect(fs.exists(source)).toBe(false);
      expect(fs.exists(file)).toBe(false);
      expect(fs.getNode("/source/readme.txt").ok).toBe(false);
      expect(fs.exists(target)).toBe(true);
    });

    it("informs the listeners of the deleted nodes and the parent", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      const root = fs.getNode("/").value as FileSystemDirectory;
      const onFile = vi.fn();
      const onRoot = vi.fn();

      fs.subscribe(file, onFile);
      fs.subscribe(root, onRoot);
      fs.deleteNode(source);

      expect(onFile).toHaveBeenCalledExactlyOnceWith({ kind: "delete", parent: root });
      expect(onRoot).toHaveBeenCalledExactlyOnceWith({ kind: "update" });
    });
  });

  it("stops informing a listener after it unsubscribes", () => {
    const listener = vi.fn();
    const unsubscribe = fs.subscribe(source, listener);

    fs.addTextFile(source, "first", "", true);
    unsubscribe();
    fs.addTextFile(source, "second", "", true);

    expect(listener).toHaveBeenCalledExactlyOnceWith({ kind: "update" });
  });
});

describe("createBaseFileSystem", () => {
  it.each([
    "/Applications/",
    "/Users/joey/Desktop/readme.txt",
    "/Users/joey/Documents/libraries.txt",
    "/bin/ls"
  ])("contains %s", (path) => {
    expect(createBaseFileSystem().getNode(path).ok).toBe(true);
  });
});
