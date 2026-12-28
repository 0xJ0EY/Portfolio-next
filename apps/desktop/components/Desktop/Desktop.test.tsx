// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { FileSystemNode } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";
import type { SystemAPIs } from "../OperatingSystem";
import { Desktop } from "./Desktop";

type FolderViewProps = {
  directory: string,
  apis: SystemAPIs,
  onFileOpen: (file: FileSystemNode) => void
};

// The icons are opened based on their position, which isn't available in jsdom. So show a list of links instead
vi.mock("../Folder/FolderView", () => ({
  default: ({ directory, apis, onFileOpen }: FolderViewProps) => {
    const nodes = unwrap(apis.fileSystem.getDirectory(directory))?.children.toArray().map(entry => entry.node) ?? [];

    return nodes.map(node => <a key={node.id} role="link" onClick={() => onFileOpen(node)}>{node.name}</a>);
  }
}));

// The content of the windows is tested next to the applications
vi.mock("../WindowManagement/WindowContainer", () => ({ default: () => null }));

describe("Desktop", () => {
  const Path = '/Users/joey/Desktop/';

  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
  });

  afterEach(cleanup);

  it.each(['readme', 'my notes', 'my  notes', 'my "notes"', "it's", 'back\\slash'])("opens the icon of a file with the name '%s'", async (name) => {
    const directory = unwrap(desktop.fileSystem.getDirectory(Path));
    if (!directory) { throw new Error("The desktop directory is missing"); }

    if (name !== 'readme') { desktop.fileSystem.addTextFile(directory, name, 'content', true); }

    render(<Desktop windowCompositor={desktop.compositor} manager={desktop.manager} apis={desktop.apis} />);

    const links = await screen.findAllByRole("link");
    const link = links.find(link => link.textContent === name);
    if (!link) { throw new Error(`There is no icon for ${name}`); }

    fireEvent.click(link);

    expect(desktop.windows()).toMatchObject([{ title: 'Notes', args: `${Path}${name}.txt` }]);
  });
});
