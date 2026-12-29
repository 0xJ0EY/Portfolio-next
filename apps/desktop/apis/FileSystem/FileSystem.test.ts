import { beforeEach, describe, expect, it, vi } from "vitest";
import { aboutConfig } from "@/applications/About/About";
import { IconHeight, IconWidth } from "@/components/Icons/FolderIcon";
import {
  addDebugAppToFileSystem,
  calculateNodePosition,
  createBaseFileSystem,
  DirectoryContent,
  DirectorySettings,
  FileSystem,
  FileSystemDirectory,
  FileSystemHyperLink,
  FileSystemNode,
  findNodeInDirectoryChain,
  getAbsolutePath,
  getIconFromNode,
  NodeEventType,
  NodeListener,
  removeDebugAppFromFileSystem
} from "./FileSystem";

function failure(message: string) {
  return { ok: false, value: new Error(message) };
}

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
    expect(calculateNodePosition({ ...settings, sortDirection: "vertical" }, content, [topLeft, bottomLeft])).toEqual(topRight);
  });

  it("can start in the top right", () => {
    expect(calculateNodePosition({ ...settings, sortOrigin: "top-right" }, content, [])).toEqual(topRight);
    expect(calculateNodePosition({ ...settings, sortOrigin: "top-right" }, content, [topRight])).toEqual(topLeft);
  });

  it("reuses a gap between the other nodes", () => {
    expect(calculateNodePosition(settings, content, [topLeft, bottomLeft, bottomRight])).toEqual(topRight);
  });

  it("handles a full directory according to its overflow behavior", () => {
    const others = [topLeft, topRight, bottomLeft, bottomRight];

    expect(calculateNodePosition(settings, content, others)).toEqual({ x: 0, y: IconHeight * 2 });
    expect(calculateNodePosition(settings, { ...content, overflowBehavior: "overlay" }, others)).toEqual(topLeft);
  });

  it("continues below the other overflowing nodes", () => {
    const others = [topLeft, topRight, bottomLeft, bottomRight, { x: 0, y: IconHeight * 2 }];

    expect(calculateNodePosition(settings, content, others)).toEqual({ x: IconWidth, y: IconHeight * 2 });
  });

  it("spreads the overlaying nodes over the directory", () => {
    const overlay: DirectoryContent = { ...content, overflowBehavior: "overlay" };
    const grid = [topLeft, topRight, bottomLeft, bottomRight];

    expect(calculateNodePosition(settings, overlay, [...grid, topLeft])).toEqual(topRight);

    // Every position has been used twice, but it still has to be placed within the directory
    expect(grid).toContainEqual(calculateNodePosition(settings, overlay, [...grid, ...grid]));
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

  function listenTo(node: FileSystemNode) {
    const listener = vi.fn<NodeListener>();
    fs.subscribe(node, listener);

    return listener;
  }

  // The same event can be sent more than once
  function expectOnlyEvent(listener: ReturnType<typeof listenTo>, event: NodeEventType) {
    expect(listener).toHaveBeenCalled();

    for (const [received] of listener.mock.calls) { expect(received).toEqual(event); }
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

      expect(fs.getImage("/source/readme.txt")).toEqual(failure("Node is not an image"));
      expect(fs.getApplication("/source/readme.txt")).toEqual(failure("Node is not an application"));
      expect(fs.getDirectory("/source/readme.txt").ok).toBe(false);
    });

    it("returns an error when the node doesn't exist", () => {
      const expected = failure("Node not found");

      expect(fs.getNode("/missing")).toEqual(expected);
      expect(fs.getDirectory("/missing")).toEqual(expected);
      expect(fs.getImage("/missing")).toEqual(expected);
      expect(fs.getApplication("/missing")).toEqual(expected);
    });

    it("returns images and applications by their path", () => {
      const applications = fs.addDirectory(fs.getNode("/").value as FileSystemDirectory, "Applications", false, false);
      const image = fs.addImage(source, "photo", ".png", "/photo.png", "A photo", true);
      const application = fs.addApplication(aboutConfig);

      expect(fs.getImage("/source/photo.png").value).toBe(image);
      expect(fs.getApplication("/Applications/About.app").value).toBe(application.value);
      expect(namesIn(applications)).toEqual(["About.app"]);
    });
  });

  describe("adding nodes", () => {
    const icon = { src: "/icon.png", alt: "Icon" };

    const additions: [string, () => FileSystemNode][] = [
      ["a directory", () => fs.addDirectory(source, "new", true, true)],
      ["a text file", () => fs.addTextFile(source, "new", "", true)],
      ["an image", () => fs.addImage(source, "new", ".png", "/new.png", "", true)],
      ["a hyperlink", () => fs.addHyperLink(source, target, "new", icon, true)],
      ["a program", () => fs.addProgram(source, { appName: "new", program: vi.fn() })]
    ];

    it.each(additions)("adds %s, and informs the listeners of the directory", (_, add) => {
      const listener = vi.fn();
      fs.subscribe(source, listener);

      const node = add();

      expect(node.parent).toBe(source);
      expect(namesIn(source)).toEqual(["new"]);
      expect(fs.exists(node)).toBe(true);
      expect(listener).toHaveBeenCalledExactlyOnceWith({ kind: "update" });
    });

    it("informs the listeners of the directory about a new application", () => {
      const applications = fs.addDirectory(fs.getNode("/").value as FileSystemDirectory, "Applications", false, false);
      const listener = vi.fn();
      fs.subscribe(applications, listener);

      expect(fs.addApplication(aboutConfig).ok).toBe(true);
      expect(listener).toHaveBeenCalledExactlyOnceWith({ kind: "update" });
    });

    it("rejects an application when its path isn't a directory", () => {
      fs.addTextFile(source, "readme", "", true);

      expect(fs.addApplication({ ...aboutConfig, path: "/source/readme.txt" })).toEqual(failure("Parent is not a directory"));
    });

    it("places the nodes next to each other", () => {
      fs.addTextFile(source, "first", "", true);
      fs.addTextFile(source, "second", "", true);

      const root = fs.getNode("/").value as FileSystemDirectory;

      for (const directory of [root, source]) {
        expect(directory.children.toArray()).toMatchObject([{ x: 0, y: 0 }, { x: IconWidth, y: 0 }]);
      }
    });

    it("keeps placing nodes on their own position when the directory is full", () => {
      const { width, height } = source.content;
      const amount = Math.floor(width / IconWidth) * Math.floor(height / IconHeight) + 1;

      for (let i = 0; i < amount; i++) {
        for (const directory of [fs.getNode("/").value as FileSystemDirectory, source]) {
          fs.addTextFile(directory, `file ${i}`, "", true);
        }
      }

      const positions = source.children.toArray().map(({ x, y }) => `${x},${y}`);

      expect(positions).toHaveLength(amount);
      expect(new Set(positions).size).toBe(amount);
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

    it("explains why a name is rejected", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      const root = fs.getNode("/").value as FileSystemDirectory;

      expect(fs.renameNode(source, "target")).toEqual(failure("Duplicate filename"));
      expect(fs.renameNode(file, "")).toEqual(failure("The name is too short"));
      expect(fs.renameNode(root, "root")).toEqual(failure("A parent is required, to rename the directory"));
    });

    it("allows a name of a single character", () => {
      expect(fs.renameNode(source, "a").ok).toBe(true);
      expect(fs.getNode("/a/").value).toBe(source);
    });

    it("informs the listeners of the node, its descendants and its parent", () => {
      const nested = fs.addDirectory(source, "nested", true, true);
      const file = fs.addTextFile(nested, "readme", "", true);
      const [onNested, onFile, onSource, onTarget] = [nested, file, source, target].map(listenTo);

      fs.renameNode(nested, "renamed");

      expectOnlyEvent(onNested, { kind: "rename", path: "/source/renamed/" });
      expectOnlyEvent(onFile, { kind: "rename", path: "/source/renamed/readme.txt" });
      expectOnlyEvent(onSource, { kind: "update" });
      expect(onTarget).not.toHaveBeenCalled();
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

      const expected = failure("Node is a parent of the target directory");

      expect(fs.moveNode(source, source)).toEqual(expected);
      expect(fs.moveNode(source, nested)).toEqual(expected);
      expect(fs.renameAndMove(source, "renamed", nested)).toEqual(expected);
      expect(source.name).toBe("source");
    });

    it("rejects nodes and directories that can't be edited", () => {
      const lockedFile = fs.addTextFile(source, "locked", "", false);
      const file = fs.addTextFile(source, "readme", "", true);
      const lockedDirectory = fs.addDirectory(target, "locked", false, false);

      const lockedFileError = failure("Node or target directory is not editable");
      const lockedDirectoryError = failure("Target directory does not allow modification");

      expect(fs.moveNode(lockedFile, target)).toEqual(lockedFileError);
      expect(fs.renameAndMove(lockedFile, "renamed", target)).toEqual(lockedFileError);
      expect(fs.moveNode(file, lockedDirectory)).toEqual(lockedDirectoryError);
      expect(fs.renameAndMove(file, "renamed", lockedDirectory)).toEqual(lockedDirectoryError);
      expect(namesIn(source)).toEqual(["locked", "readme"]);
    });

    it("rejects a name that already exists in the other directory", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      const existing = fs.addTextFile(target, "readme", "", true);

      expect(fs.moveNode(file, target)).toEqual(failure("Duplicate filename"));
      expect(fs.renameAndMove(file, "readme", target)).toEqual(failure("Duplicate filename"));

      expect(fs.getNode("/source/readme.txt").value).toBe(file);
      expect(fs.getNode("/target/readme.txt").value).toBe(existing);
      expect(namesIn(target)).toEqual(["readme"]);
    });

    it("allows moving a node within the same directory", () => {
      fs.addTextFile(source, "first", "", true);
      const file = fs.addTextFile(source, "second", "", true);
      fs.addTextFile(source, "third", "", true);

      expect(fs.moveNode(file, source).value).toMatchObject({ node: { name: "second" }, x: IconWidth });
      expect(namesIn(source)).toEqual(["first", "second", "third"]);
    });

    it("only removes the moved node from the original directory", () => {
      fs.addTextFile(source, "first", "", true);
      const file = fs.addTextFile(source, "second", "", true);

      fs.moveNode(file, target);

      expect(namesIn(source)).toEqual(["first"]);
    });

    it("informs the listeners of the node and the original directory", () => {
      const file = fs.addTextFile(source, "readme", "", true);
      const [onFile, onSource] = [file, source].map(listenTo);

      fs.moveNode(file, target);

      expectOnlyEvent(onFile, { kind: "rename", path: "/target/readme.txt" });
      expectOnlyEvent(onSource, { kind: "update" });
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
    expect(namesIn(source)).toEqual([]);
    expect(namesIn(target)).toEqual(["notes"]);
  });

  it("informs the listeners of the node and both directories when renaming and moving", () => {
    const file = fs.addTextFile(source, "readme", "", true);
    const [onFile, onSource, onTarget] = [file, source, target].map(listenTo);

    fs.renameAndMove(file, "notes", target);

    expectOnlyEvent(onFile, { kind: "rename", path: "/target/notes.txt" });
    expectOnlyEvent(onSource, { kind: "update" });
    expectOnlyEvent(onTarget, { kind: "update" });
  });

  it("rejects renaming a node to another name within the same directory", () => {
    const file = fs.addTextFile(source, "readme", "", true);
    fs.addTextFile(source, "notes", "", true);

    expect(fs.renameAndMove(file, "notes", source)).toEqual(failure("Duplicate filename"));
    expect(namesIn(source)).toEqual(["readme", "notes"]);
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

    it("keeps the other nodes in the directory", () => {
      fs.addTextFile(source, "first", "", true);
      const file = fs.addTextFile(source, "second", "", true);

      fs.deleteNode(file);

      expect(namesIn(source)).toEqual(["first"]);
    });

    it("can't delete the root directory", () => {
      const root = fs.getNode("/").value as FileSystemDirectory;

      fs.deleteNode(root);

      expect(fs.exists(root)).toBe(true);
      expect(fs.exists(source)).toBe(true);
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

  it("keeps informing the other listeners of the same node", () => {
    const [first, second] = [source, source].map(listenTo);

    fs.unsubscribe(source, second);
    fs.addTextFile(source, "readme", "", true);

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("returns an error when a node isn't part of the directory", () => {
    const file = fs.addTextFile(source, "readme", "", true);

    expect(findNodeInDirectoryChain(source, file)).toMatchObject({ ok: true, value: { value: { node: { name: "readme" } } } });
    expect(findNodeInDirectoryChain(target, file)).toEqual(failure("Unable to find node within the directory chain"));
  });

  it("uses the icon of the node, or the default of its kind", () => {
    const icon = { src: "/icon.png", alt: "Icon" };

    expect(getIconFromNode(source)).toEqual({ src: "/icons/folder-icon.png", alt: "Directory icon" });
    expect(getIconFromNode(fs.addDirectory(source, "directory", true, true, icon))).toEqual(icon);
    expect(getIconFromNode(fs.addHyperLink(source, target, "link", icon, true))).toEqual(icon);
    expect(getIconFromNode(fs.addTextFile(source, "text", "", true))).toEqual({ src: "/icons/file-icon.png", alt: "File icon" });
    expect(getIconFromNode(fs.addImage(source, "image", ".png", "/image.png", "", true)))
      .toEqual({ src: "/icons/file-icon.png", alt: "Image icon" });
    expect(getIconFromNode(fs.addProgram(source, { appName: "program", program: vi.fn() })))
      .toEqual({ src: "/icons/file-icon.png", alt: "Program icon" });
  });
});

describe("createBaseFileSystem", () => {
  function listNodes(node: FileSystemNode): FileSystemNode[] {
    if (node.kind !== "directory") { return [node]; }

    return [node, ...node.children.toArray().flatMap(entry => listNodes(entry.node))];
  }

  // Listeners and directories are matched by the id of a node
  it("gives every node an unique id", () => {
    const nodes = listNodes(createBaseFileSystem().getNode("/").value as FileSystemDirectory);

    expect(nodes.length).toBeGreaterThan(20);
    expect(new Set(nodes.map(node => node.id)).size).toBe(nodes.length);
  });

  it.each([
    ["/Applications/", "/icons/icon-applications-folder.png", "Application folder"],
    ["/Users/joey/Documents/", "/icons/icon-documents-folder.png", "Documents folder"],
    ["/Users/joey/Trash/", "/icons/trash-icon.png", "Trash can icon"],
    ["/Users/joey/Desktop/Applications", "/icons/icon-applications-folder.png", "Application folder"],
    ["/Users/joey/Desktop/Doom", "/icons/doom-icon.png", "Play Doom"],
    ["/Users/joey/Desktop/Algorithms", "/icons/algorithm-visualizer-icon.png", "Start Algorithm Visualizer"]
  ])("shows a custom icon for %s", (path, src, alt) => {
    const node = createBaseFileSystem().getNode(path).value as FileSystemNode;

    expect(getIconFromNode(node)).toEqual({ src, alt });
  });

  it.each([
    ["/Users/joey/Desktop/Applications", "/Applications/"],
    ["/Users/joey/Desktop/Doom", "/Applications/Doom.app"],
    ["/Users/joey/Desktop/Algorithms", "/Applications/Algorithms.app"]
  ])("links %s to %s", (path, target) => {
    const fs = createBaseFileSystem();

    expect(fs.getNode(path).value).toMatchObject({ kind: "hyperlink", editable: true });
    expect((fs.getNode(path).value as FileSystemHyperLink).target).toBe(fs.getNode(target).value);
  });

  it.each(["/Users/joey/", "/Users/joey/Desktop/", "/Users/joey/Documents/", "/Users/joey/Trash/"])("only allows the content of %s to be edited", (path) => {
    expect(createBaseFileSystem().getNode(path).value).toMatchObject({ editable: false, editableContent: true });
  });

  it.each(["/", "/Applications/", "/Users/", "/home/", "/bin/"])("doesn't allow %s or its content to be edited", (path) => {
    expect(createBaseFileSystem().getNode(path).value).toMatchObject({ editable: false, editableContent: false });
  });

  it.each(["/Applications/Finder.app", "/bin/ls"])("doesn't allow %s to be edited", (path) => {
    expect(createBaseFileSystem().getNode(path).value).toMatchObject({ editable: false });
  });

  it.each([
    ["/Users/joey/Desktop/readme.txt", { content: expect.stringContaining("welcome to my portfolio") }],
    ["/Users/joey/Documents/libraries.txt", { content: expect.stringContaining("https://threejs.org/") }],
    ["/Users/joey/Trash/Cheems.png", { source: "/images/temp.png" }]
  ])("contains %s, which can be edited", (path, expected) => {
    expect(createBaseFileSystem().getNode(path).value).toMatchObject({ ...expected, editable: true });
  });

  it("can add and remove the debug application", () => {
    const fs = createBaseFileSystem();
    const path = "/Applications/Debug.app";

    expect(fs.getApplication(path).ok).toBe(false);

    addDebugAppToFileSystem(fs);
    expect(fs.getApplication(path).ok).toBe(true);

    removeDebugAppFromFileSystem(fs);
    expect(fs.getApplication(path).ok).toBe(false);

    // The application might have been removed already
    expect(() => removeDebugAppFromFileSystem(fs)).not.toThrow();
  });

  it.each([
    "/Applications/",
    "/Users/joey/Desktop/readme.txt",
    "/Users/joey/Documents/libraries.txt",
    "/bin/ls"
  ])("contains %s", (path) => {
    expect(createBaseFileSystem().getNode(path).ok).toBe(true);
  });
});
