// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FileSystemItemDragDrop } from "@/apis/DragAndDrop/DragAndDrop";
import { FileSystemDirectory, FileSystemNode, NodeListener } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";
// Removes the rendered components after every test
import "@/test/view";
import { Dock } from "./Dock";

describe("Dock", () => {
  const Home = '/Users/joey/';

  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
    render(<Dock apis={desktop.apis} manager={desktop.manager} windowCompositor={desktop.compositor} />);
  });

  function getDirectory(path: string): FileSystemDirectory {
    const directory = desktop.fileSystem.getDirectory(path);
    if (!directory.ok) { throw directory.value; }

    return directory.value;
  }

  function listenTo(node: FileSystemNode) {
    const listener = vi.fn<NodeListener>();
    desktop.fileSystem.subscribe(node, listener);

    return listener;
  }

  function dropOn(icon: string, items: FileSystemNode[]): void {
    const detail = { nodes: items.map(item => ({ item })) };

    act(() => { fireEvent(screen.getByAltText(icon), new CustomEvent(FileSystemItemDragDrop, { detail, bubbles: true })); });
  }

  it("moves the dropped files to the trash, and informs the views of both directories", () => {
    const [home, trash] = [getDirectory(Home), getDirectory(`${Home}Trash/`)];
    const files = ['first', 'second'].map(name => desktop.fileSystem.addTextFile(home, name, '', true));
    const [onHome, onTrash] = [home, trash].map(listenTo);

    // The views read the content of the directory when they are informed
    let visible: string[] = [];
    desktop.fileSystem.subscribe(trash, () => { visible = trash.children.toArray().map(entry => entry.node.name); });

    dropOn("Trash can", files);

    expect(visible).toEqual(['Cheems', 'first', 'second']);
    expect(onHome).toHaveBeenCalledWith({ kind: 'update' });
    expect(onTrash).toHaveBeenCalledExactlyOnceWith({ kind: 'update' });
    expect(files.map(file => file.parent)).toEqual([trash, trash]);
  });

  it("doesn't move files that can't be edited", () => {
    const program = desktop.fileSystem.getNode('/bin/ls').value as FileSystemNode;

    dropOn("Trash can", [program]);

    expect(desktop.fileSystem.getNode('/bin/ls').value).toBe(program);
    expect(getDirectory(`${Home}Trash/`).children.count()).toBe(1);
  });
});
