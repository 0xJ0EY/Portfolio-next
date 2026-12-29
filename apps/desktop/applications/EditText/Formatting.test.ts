// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { selectRange, setMarkedContent } from "@/test/selection";
import { applyInline, blockTypeAt, deleteRange, insertHorizontalLine, insertText, normalizeTopLevelBlocks, removeInline, setBlockType, setLink, toggleInline, toggleList } from "./Formatting";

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

  it("doesn't format the whitespace between blocks", () => {
    const html = change('<p>[one</p> <p>two]</p>', (root, range) => applyInline(root, range, 'b'));
    expect(html).toBe('<p><b>one</b></p> <p><b>two</b></p>');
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

  it.each([
    ["start", '<p>one[</p><p><b>two]</b></p>', '<p>one</p><p>two</p>'],
    ["end", '<p><b>[one</b></p><p>]two</p>', '<p>one</p><p>two</p>']
  ])("ignores a block that is only touched by the %s of the selection", (_, content, expected) => {
    expect(change(content, (root, range) => toggleInline(root, range, 'b'))).toBe(expected);
  });

  it.each([
    ["before", '<p><b>one</b>[two]</p>', '<p><b>onetwo</b></p>'],
    ["after", '<p>[one]<b>two</b></p>', '<p><b>onetwo</b></p>'],
    ["on both sides of", '<p><b>one</b>[two]<b>three</b></p>', '<p><b>onetwothree</b></p>']
  ])("merges with text %s it that has the same format, and keeps the selection", (_, content, expected) => {
    const selection = applyInline(root, setMarkedContent(root, content), 'b');

    expect(root.innerHTML).toBe(expected);
    expect(content).toContain(`[${selection.toString()}]`);
  });

  it("doesn't merge with the same format when there is text in between", () => {
    const html = change('<p><b>one</b> [two]</p>', (root, range) => applyInline(root, range, 'b'));
    expect(html).toBe('<p><b>one</b> <b>two</b></p>');
  });

  it.each([
    ["merges with a link to the same address", 'https://one.com', '<p><a href="https://one.com">onetwo</a></p>'],
    ["stays separate from a link to another address", 'https://two.com', '<p><a href="https://one.com">one</a><a href="https://two.com">two</a></p>']
  ])("a link %s", (_, href, expected) => {
    const html = change('<p><a href="https://one.com">one</a>[two]</p>', (root, range) => setLink(root, range, href));
    expect(html).toBe(expected);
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
    ["removes an item from the list", '<ul><li>one</li><li>[two]</li></ul>', '<ul><li>one</li></ul><p>two</p>'],
    ["combines different blocks", '<p>[one</p><ol><li>two</li></ol><p>three]</p>', '<ul><li>one</li><li>two</li><li>three</li></ul>'],
    ["adds the blocks to a selected list", '<ul><li>[one</li></ul><p>two]</p>', '<ul><li>one</li><li>two</li></ul>'],
    ["keeps another type of list separate", '<ol><li>one</li></ol><p>[two]</p>', '<ol><li>one</li></ol><ul><li>two</li></ul>'],
    ["keeps a horizontal line", '<p>[one</p><hr><p>two]</p>', '<ul><li>one</li></ul><hr><ul><li>two</li></ul>'],
    ["leaves room to type in an empty item", '<p>[]</p>', '<ul><li><br></li></ul>'],
    ["leaves room to type in an empty paragraph", '<ul><li>[]</li></ul>', '<p><br></p>']
  ])("toggling a list %s", (_, content, expected) => {
    expect(change(content, (root, range) => toggleList(root, range, 'ul'))).toBe(expected);
  });

  it.each([
    ["merges the blocks", '<h1>o[ne</h1><p>two</p><p>t]hree</p>', '<h1>ohree</h1>'],
    ["merges the list items", '<ul><li>o[ne</li><li>two</li><li>t]hree</li></ul>', '<ul><li>ohree</li></ul>'],
    ["keeps a single item when complete items are selected", '<ul>[<li>one</li><li>two</li>]<li>three</li></ul>', '<ul><li><br></li><li>three</li></ul>'],
    ["removes a list that is empty afterwards", '<p>o[ne</p><ul><li>two</li><li>t]hree</li></ul>', '<p>ohree</p>'],
    ["removes a list when all of its items are selected", '<p>o[ne</p><ul><li>two</li>]</ul>', '<p>o</p>'],
    ["leaves room to type in an empty block", '<p>[<b>one</b> and <b>two</b>]</p>', '<p><br></p>'],
    ["doesn't merge with a caption", '<p>o[ne</p><figure><figcaption>t]wo</figcaption></figure>', '<p>o</p><figure><figcaption>wo</figcaption></figure>']
  ])("deleting a selection %s", (_, content, expected) => {
    expect(change(content, deleteRange)).toBe(expected);
  });

  it.each([
    ["splits the block", '<h1>one[]two</h1>', '<h1>one</h1><hr><h1>two</h1>'],
    ["adds a paragraph at the end", '<p>one[]</p>', '<p>one</p><hr><p><br></p>'],
    ["is placed after a list", '<ul><li>o[]ne</li><li>two</li></ul>', '<ul><li>one</li><li>two</li></ul><hr><p><br></p>'],
    ["is placed between blocks", '<p>one</p>[]<p>two</p>', '<p>one</p><hr><p>two</p>'],
    ["replaces an empty paragraph", '<p>[]<br></p>', '<hr><p><br></p>'],
    ["replaces the selection", '<p>o[ne</p><p>t]wo</p>', '<p>o</p><hr><p>wo</p>'],
    ["removes a block that is empty afterwards", '<p>o[ne</p><p>two]</p>', '<p>o</p><hr><p><br></p>'],
    ["doesn't replace a caption", '<figure><figcaption>[one]</figcaption></figure>', '<figure><figcaption>one</figcaption></figure><hr><p><br></p>']
  ])("a horizontal line %s", (_, content, expected) => {
    expect(change(content, insertHorizontalLine)).toBe(expected);
  });

  it.each([
    ["a new paragraph", '<p>one[]</p>', '<p>one</p><hr><p>new<br></p>'],
    ["the next list", '<p>one[]</p><ul><li>two</li></ul>', '<p>one</p><hr><ul><li>newtwo</li></ul>']
  ])("continues in %s after adding a horizontal line", (_, content, expected) => {
    const html = change(content, (root, range) => {
      const caret = insertHorizontalLine(root, range);
      insertText(root, caret, 'new');

      return caret;
    });

    expect(html).toBe(expected);
  });

  it.each([
    ["replaces the selection", '<p>o[n]e</p>', '<p>onewe</p>'],
    ["is placed in a paragraph when there is none", '<p>one</p>[]<p>two</p>', '<p>one</p><p>new</p><p>two</p>']
  ])("text %s", (_, content, expected) => {
    insertText(root, setMarkedContent(root, content), 'new');
    expect(root.innerHTML).toBe(expected);
  });

  it.each([
    ['<ul><li>o[]ne</li></ul>', 'ul'],
    ['<p>one</p>[]<hr>', 'hr'],
    ['<p>one</p>[]', '']
  ])("the block type in %s is '%s'", (content, expected) => {
    expect(blockTypeAt(root, setMarkedContent(root, content))).toBe(expected);
  });

  it("places loose content in paragraphs, and keeps the selection", () => {
    selectRange(setMarkedContent(root, 'one [two]<div>three</div>'));
    normalizeTopLevelBlocks(root);

    expect(root.innerHTML).toBe('<p>one two</p><p>three</p>');
    expect(window.getSelection()?.toString()).toBe('two');
  });

  // The position of the caret afterwards is marked with |
  it.each([
    ["adds a paragraph when there is nothing", '[]', '<p>|<br></p>'],
    ["wraps a line break", '[]<br>', '<p>|<br></p>'],
    ["wraps all the content up to the next block", '<b>one</b>[]two<p>three</p>', '<p><b>one</b>|two</p><p>three</p>'],
    ["replaces a div", '<div>[]<b>one</b></div>', '<p>|<b>one</b></p>'],
    ["keeps the caret before a block", 'one[]<p>two</p>', '<p>one|</p><p>two</p>'],
    ["moves the caret into the next block", '<b>one</b>[]<p>two</p>', '<p><b>one</b></p><p>|two</p>'],
    ["moves the caret into the last block", 'one<p>two</p>[]', '<p>one</p><p>two|</p>'],
    ["leaves blocks with whitespace in between untouched", '<p>one</p> <p>t[]wo</p>', '<p>one</p> <p>t|wo</p>']
  ])("normalizing %s", (_, content, expected) => {
    selectRange(setMarkedContent(root, content));
    normalizeTopLevelBlocks(root);

    window.getSelection()?.getRangeAt(0).insertNode(document.createTextNode('|'));
    expect(root.innerHTML).toBe(expected);
  });
});
