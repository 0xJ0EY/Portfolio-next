// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { createBaseFileSystem, FileSystem } from "./FileSystem";
import { documentToPlainText, plainTextToDocument, renderDocument, sanitizeDocument } from "./Document";
import { projectDocumentPath, ProjectLanguages, Projects } from "./Projects";

const ImagePath = '/Users/joey/Trash/Cheems.png';

describe("Document", () => {
  let fs: FileSystem;

  beforeEach(() => { fs = createBaseFileSystem(); });

  function render(html: string, mode: 'view' | 'edit'): HTMLElement {
    const element = document.createElement('div');
    element.innerHTML = renderDocument(html, fs, mode);

    return element;
  }

  it.each([
    ["scripts", '<p>one<script>alert(1)</script></p>', '<p>one</p>'],
    ["attributes", '<p onclick="alert(1)" style="color: red">one</p>', '<p>one</p>'],
    ["unsafe links", '<p><a href="javascript:alert(1)">one</a></p>', '<p>one</p>'],
    ["images from outside of the file system", '<p>one</p><img src="x" onerror="alert(1)">', '<p>one</p>']
  ])("removes %s", (_, html, expected) => {
    expect(sanitizeDocument(html)).toBe(expected);
  });

  it("keeps the supported content", () => {
    const html = ' one<h1>two</h1><p><b>three</b><br><u>four</u></p><hr><ol><li><a href="https://example.com">five</a></li></ol>';
    expect(sanitizeDocument(html)).toBe(html);
  });

  it("shows the images of the file system, and marks the ones that are missing", () => {
    const [image, missing] = render(`<img data-path="${ImagePath}"><img data-path="/unknown.png">`, 'view').querySelectorAll('img');

    expect(image.getAttribute('src')).toBe('/images/temp.png');
    expect(image.hasAttribute('data-missing')).toBe(false);
    expect(missing.hasAttribute('data-missing')).toBe(true);
  });

  it("only has an editable caption while editing", () => {
    const html = `<figure><img data-path="${ImagePath}"></figure>`;

    expect(render(html, 'view').querySelector('figcaption')).toBeNull();
    expect(render(html, 'edit').querySelector('figcaption')?.getAttribute('contenteditable')).toBe('true');
  });

  it("can edit the documents of the projects without losing content", () => {
    for (const path of Projects.flatMap(project => ProjectLanguages.map(language => projectDocumentPath(project, language)))) {
      const node = fs.getDocument(path);
      if (!node.ok) { throw node.value; }

      const editor = render(node.value.content, 'edit');

      expect(editor.querySelectorAll('[data-missing]'), path).toHaveLength(0);
      expect(sanitizeDocument(editor.innerHTML), path).toBe(sanitizeDocument(node.value.content));
    }
  });

  it("converts to and from plain text", () => {
    const lines = ['one', '', '<two> & three'];

    expect(documentToPlainText(plainTextToDocument(lines))).toEqual(lines);
    expect(documentToPlainText(`<ul><li>one</li></ul><hr><img data-path="${ImagePath}">`)).toEqual(['- one', '---', `[image: ${ImagePath}]`]);
  });
});
