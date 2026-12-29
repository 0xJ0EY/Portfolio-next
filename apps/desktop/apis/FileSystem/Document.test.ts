// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { createBaseFileSystem, FileSystem } from "./FileSystem";
import { documentToPlainText, isSafeLink, plainTextToDocument, renderDocument, sanitizeDocument, serializeFileName } from "./Document";
import { projectDocumentPath, ProjectLanguages, Projects } from "./Projects";

const ImagePath = '/Users/joey/Trash/Cheems.png';

describe("sanitizeDocument", () => {
  it.each([
    ["scripts", '<p>one<script>alert(1)</script></p>', '<p>one</p>'],
    ["attributes", '<p onclick="alert(1)" style="color: red" class="a">one</p>', '<p>one</p>'],
    ["unsafe links", '<p><a href="javascript:alert(1)">one</a></p>', '<p>one</p>'],
    ["images from outside of the file system", '<p>one</p><img src="x" onerror="alert(1)">', '<p>one</p>'],
    ["unknown elements", '<section><p>one</p></section><custom-element>two</custom-element>', '<p>one</p>two'],
    ["empty captions", `<figure><img data-path="${ImagePath}"><figcaption> </figcaption></figure>`, `<figure><img data-path="${ImagePath}"></figure>`]
  ])("removes %s", (_, html, expected) => {
    expect(sanitizeDocument(html)).toBe(expected);
  });

  it.each([
    ["the names of the inline elements", '<p><strong>one</strong> <em>two</em></p>', '<p><b>one</b> <i>two</i></p>'],
    ["a div into a paragraph", '<div>one</div>', '<p>one</p>'],
    ["an image without a figure", `<img src="/x.png" data-path="${ImagePath}">`, `<figure><img data-path="${ImagePath}"></figure>`],
    ["a figure without an image into its caption", '<figure><figcaption>one</figcaption></figure>', '<p>one</p>']
  ])("changes %s", (_, html, expected) => {
    expect(sanitizeDocument(html)).toBe(expected);
  });

  it("keeps the space at the start of the content", () => {
    expect(sanitizeDocument(' one <b>two</b>')).toBe(' one <b>two</b>');
  });

  it("only uses the body of a complete page", () => {
    const html = '<!DOCTYPE html><html><head><title>one</title><style>p { color: red }</style></head><body><p>two</p></body></html>';
    expect(sanitizeDocument(html)).toBe('<p>two</p>');
  });

  it("keeps the supported content", () => {
    const html = '<h1>one</h1><p>two<br><u>three</u></p><hr><ol><li><a href="https://example.com">four</a></li></ol>';
    expect(sanitizeDocument(html)).toBe(html);
  });
});

describe("renderDocument", () => {
  let fs: FileSystem;

  beforeEach(() => { fs = createBaseFileSystem(); });

  function render(html: string, mode: 'view' | 'edit'): HTMLElement {
    const element = document.createElement('div');
    element.innerHTML = renderDocument(html, fs, mode, { captionPlaceholder: 'Add a caption' });

    return element;
  }

  it("shows the images of the file system", () => {
    const image = render(`<img data-path="${ImagePath}">`, 'view').querySelector('img');

    expect(image?.getAttribute('src')).toBe('/images/temp.png');
    expect(image?.getAttribute('alt')).toBe('A lovely debug image');
    expect(image?.hasAttribute('data-missing')).toBe(false);
  });

  it.each([
    ["doesn't exist", '/unknown.png'],
    ["isn't an image", '/Users/joey/Documents/libraries.txt']
  ])("marks an image as missing when the file %s", (_, path) => {
    const image = render(`<img data-path="${path}">`, 'view').querySelector('img');

    expect(image?.hasAttribute('data-missing')).toBe(true);
    expect(image?.hasAttribute('src')).toBe(false);
    expect(image?.getAttribute('alt')).toBe(path);
  });

  it("opens links in a new tab, except while editing", () => {
    const html = '<p><a href="https://example.com">one</a></p>';

    expect(render(html, 'view').querySelector('a')?.getAttribute('target')).toBe('_blank');
    expect(render(html, 'edit').innerHTML).toBe(html);
  });

  it("only has an editable caption while editing", () => {
    const html = `<figure><img data-path="${ImagePath}"></figure>`;
    expect(render(html, 'view').querySelector('figcaption')).toBeNull();

    const figure = render(html, 'edit').querySelector('figure');
    const caption = figure?.querySelector('figcaption');

    expect(figure?.getAttribute('contenteditable')).toBe('false');
    expect(caption?.getAttribute('contenteditable')).toBe('true');
    expect(caption?.getAttribute('data-placeholder')).toBe('Add a caption');
  });

  const documents = Projects.flatMap(project => ProjectLanguages.map(language => projectDocumentPath(project, language)));

  it.each(documents)("can edit %s without losing content", (path) => {
    const node = fs.getDocument(path);
    if (!node.ok) { throw node.value; }

    const { content } = node.value;
    const editor = render(content, 'edit');

    expect(editor.querySelectorAll('[data-missing]')).toHaveLength(0);
    expect(sanitizeDocument(editor.innerHTML)).toBe(sanitizeDocument(content));
  });
});

describe("plain text", () => {
  it("converts lines into escaped paragraphs", () => {
    expect(plainTextToDocument(['<b>one</b> & two', '', 'three'])).toBe('<p>&lt;b&gt;one&lt;/b&gt; &amp; two</p><p><br></p><p>three</p>');
  });

  it("converts a document into lines", () => {
    const html = `<h1>one</h1><p>two <b>three</b></p><ul><li>four</li><li>five</li></ul><hr><figure><img data-path="${ImagePath}"><figcaption>six</figcaption></figure>`;

    expect(documentToPlainText(html)).toEqual(['one', 'two three', '- four', '- five', '---', `[image: ${ImagePath}]`, 'six']);
  });

  it("keeps the same text", () => {
    const lines = ['one', '', '<two> & three'];
    expect(documentToPlainText(plainTextToDocument(lines))).toEqual(lines);
  });
});

it.each([
  ['https://example.com', true],
  ['HTTP://example.com', true],
  ['mailto:someone@example.com', true],
  ['javascript:alert(1)', false],
  ['data:text/html,one', false],
  ['example.com', false]
])("checks if %s is a safe link", (href, expected) => {
  expect(isSafeLink(href)).toBe(expected);
});

it("creates a file name from a title", () => {
  expect(serializeFileName(' J-Script: (2024)! ')).toBe('J_Script_2024');
});
