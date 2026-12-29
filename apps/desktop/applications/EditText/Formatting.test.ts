// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { selectRange, setMarkedContent } from "@/test/selection";
import { applyInline, deleteRange, insertHorizontalLine, normalizeTopLevelBlocks, removeInline, setBlockType, setLink, toggleInline, toggleList } from "./Formatting";

describe("Formatting", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    root.setAttribute('contenteditable', 'true');
    document.body.appendChild(root);
  });

  afterEach(() => { root.remove(); });

  // The selection within the content is marked with [ and ]
  function change(content: string, action: (root: HTMLElement, range: Range) => Range): string {
    action(root, setMarkedContent(root, content));
    return root.innerHTML;
  }

  it("applies a format to text in multiple blocks", () => {
    const html = change('<p>o[ne</p><h1>t]wo</h1>', (root, range) => applyInline(root, range, 'b'));
    expect(html).toBe('<p>o<b>ne</b></p><h1><b>t</b>wo</h1>');
  });

  it("removes a format from the middle of the text", () => {
    const html = change('<p><b>one [two] three</b></p>', (root, range) => removeInline(root, range, 'b'));
    expect(html).toBe('<p><b>one </b>two<b> three</b></p>');
  });

  it("only removes a format with a toggle when everything is formatted", () => {
    const toggle = (root: HTMLElement, range: Range) => toggleInline(root, range, 'b');

    expect(change('<p>[<b>one</b> two]</p>', toggle)).toBe('<p><b>one two</b></p>');
    expect(change('<p>[<b>one two</b>]</p>', toggle)).toBe('<p>one two</p>');
  });

  // FIXME: The empty text nodes that are left by splitting the text prevent the elements from being merged
  it.fails("merges with text next to it that has the same format", () => {
    const html = change('<p><b>one</b>[two]</p>', (root, range) => applyInline(root, range, 'b'));
    expect(html).toBe('<p><b>onetwo</b></p>');
  });

  it("replaces an existing link", () => {
    const html = change('<p><a href="https://old.com">[one]</a></p>', (root, range) => setLink(root, range, 'https://new.com'));
    expect(html).toBe('<p><a href="https://new.com">one</a></p>');
  });

  it("takes an item out of the list when its type changes", () => {
    const html = change('<ul><li>one</li><li>[two]</li><li>three</li></ul>', (root, range) => setBlockType(root, range, 'h1'));
    expect(html).toBe('<ul><li>one</li></ul><h1>two</h1><ul><li>three</li></ul>');
  });

  it.each([
    ["merges with the lists around it", '<ul><li>one</li></ul><p>[two]</p><ul><li>three</li></ul>', '<ul><li>one</li><li>two</li><li>three</li></ul>'],
    ["changes the type of a list", '<ol><li>[one]</li><li>two</li></ol>', '<ul><li>one</li><li>two</li></ul>'],
    ["removes an item from the list", '<ul><li>one</li><li>[two]</li></ul>', '<ul><li>one</li></ul><p>two</p>']
  ])("toggling a list %s", (_, content, expected) => {
    expect(change(content, (root, range) => toggleList(root, range, 'ul'))).toBe(expected);
  });

  it.each([
    ["merges the blocks", '<h1>o[ne</h1><p>two</p><p>t]hree</p>', '<h1>ohree</h1>'],
    ["merges the list items", '<ul><li>o[ne</li><li>two</li><li>t]hree</li></ul>', '<ul><li>ohree</li></ul>'],
    ["keeps a single item when complete items are selected", '<ul>[<li>one</li><li>two</li>]<li>three</li></ul>', '<ul><li><br></li><li>three</li></ul>'],
    ["removes a list that is empty afterwards", '<p>o[ne</p><ul><li>two</li><li>t]hree</li></ul>', '<p>ohree</p>']
  ])("deleting a selection %s", (_, content, expected) => {
    expect(change(content, deleteRange)).toBe(expected);
  });

  it.each([
    ["splits the block", '<h1>one[]two</h1>', '<h1>one</h1><hr><h1>two</h1>'],
    ["adds a paragraph at the end", '<p>one[]</p>', '<p>one</p><hr><p><br></p>'],
    ["is placed after a list", '<ul><li>o[]ne</li><li>two</li></ul>', '<ul><li>one</li><li>two</li></ul><hr><p><br></p>']
  ])("a horizontal line %s", (_, content, expected) => {
    expect(change(content, insertHorizontalLine)).toBe(expected);
  });

  it("places loose content in paragraphs, and keeps the selection", () => {
    selectRange(setMarkedContent(root, 'one [two]<div>three</div>'));
    normalizeTopLevelBlocks(root);

    expect(root.innerHTML).toBe('<p>one two</p><p>three</p>');
    expect(window.getSelection()?.toString()).toBe('two');
  });
});
