// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { selectRange, setMarkedContent } from "@/test/selection";
import { applyInline, blockTypeAt, deleteRange, insertHorizontalLine, insertText, isRangeFormatted, normalizeTopLevelBlocks, removeInline, setBlockType, setLink, toggleInline, toggleList, topLevelBlockOf } from "./Formatting";

describe("Formatting", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    root.setAttribute('contenteditable', 'true');
    document.body.appendChild(root);
  });

  afterEach(() => { root.remove(); });

  // The selection within the content is marked with [ and ]
  function change(content: string, action: (root: HTMLElement, range: Range) => Range): { html: string, selected: string } {
    const range = action(root, setMarkedContent(root, content));
    return { html: root.innerHTML, selected: range.toString() };
  }

  describe("inline formatting", () => {
    it.each([
      ["a part of the text", '<p>one [two] three</p>', '<p>one <b>two</b> three</p>', 'two'],
      ["text in multiple blocks", '<p>o[ne</p><h1>t]wo</h1>', '<p>o<b>ne</b></p><h1><b>t</b>wo</h1>', 'net'],
      ["text that is partially formatted", '<p>[one <b>two</b>]</p>', '<p><b>one two</b></p>', 'one two'],
      ["text with another format", '<p><i>one [two]</i></p>', '<p><i>one <b>two</b></i></p>', 'two'],
      ["list items", '<ul><li>[one</li><li>two]</li></ul>', '<ul><li><b>one</b></li><li><b>two</b></li></ul>', 'onetwo']
    ])("applies the format to %s", (_, content, html, selected) => {
      expect(change(content, (root, range) => applyInline(root, range, 'b'))).toEqual({ html, selected });
    });

    // FIXME: The empty text nodes that are left by splitting the text prevent the elements from being merged
    it.fails("merges with text next to it that has the same format", () => {
      const { html } = change('<p><b>one</b>[two]</p>', (root, range) => applyInline(root, range, 'b'));
      expect(html).toBe('<p><b>onetwo</b></p>');
    });

    it.each([
      ["all the text", '<p><b>[one]</b></p>', '<p>one</p>', 'one'],
      ["the middle of the text", '<p><b>one [two] three</b></p>', '<p><b>one </b>two<b> three</b></p>', 'two'],
      ["text in multiple blocks", '<p><b>o[ne</b></p><p><b>t]wo</b></p>', '<p><b>o</b>ne</p><p>t<b>wo</b></p>', 'net'],
      ["text with another format", '<p><b><i>[one]</i></b></p>', '<p><i>one</i></p>', 'one']
    ])("removes the format from %s", (_, content, html, selected) => {
      expect(change(content, (root, range) => removeInline(root, range, 'b'))).toEqual({ html, selected });
    });

    it("only removes the format with a toggle when everything is formatted", () => {
      const toggle = (root: HTMLElement, range: Range) => toggleInline(root, range, 'b');

      expect(change('<p>[<b>one</b> two]</p>', toggle).html).toBe('<p><b>one two</b></p>');
      expect(change('<p>[<b>one two</b>]</p>', toggle).html).toBe('<p>one two</p>');
    });

    it.each([
      ['<p><b>[one]</b></p>', true],
      ['<p><b>o[]ne</b></p>', true],
      ['<p>[<b>one</b> two]</p>', false],
      ['<p>o[]ne</p>', false],
      ['<p>[]<br></p>', false]
    ])("detects if '%s' is formatted", (content, expected) => {
      expect(isRangeFormatted(root, setMarkedContent(root, content), 'b')).toBe(expected);
    });

    it("replaces an existing link", () => {
      const link = (root: HTMLElement, range: Range) => setLink(root, range, 'https://new.com');

      expect(change('<p>[one] two</p>', link).html).toBe('<p><a href="https://new.com">one</a> two</p>');
      expect(change('<p><a href="https://old.com">[one]</a></p>', link).html).toBe('<p><a href="https://new.com">one</a></p>');
    });

    it("doesn't merge links to different addresses", () => {
      const content = '<p><a href="https://old.com">one</a>[two]</p>';
      const { html } = change(content, (root, range) => setLink(root, range, 'https://new.com'));

      expect(html).toBe('<p><a href="https://old.com">one</a><a href="https://new.com">two</a></p>');
    });
  });

  describe("blocks", () => {
    it.each([
      ["a paragraph", '<p>[one]</p><p>two</p>', '<h1>one</h1><p>two</p>'],
      ["multiple blocks", '<p>o[ne</p><h2>t]wo</h2>', '<h1>one</h1><h1>two</h1>'],
      ["a list item", '<ul><li>one</li><li>[two]</li><li>three</li></ul>', '<ul><li>one</li></ul><h1>two</h1><ul><li>three</li></ul>'],
      ["the only list item", '<ol><li>[one]</li></ol>', '<h1>one</h1>']
    ])("changes the type of %s", (_, content, expected) => {
      expect(change(content, (root, range) => setBlockType(root, range, 'h1')).html).toBe(expected);
    });

    it("keeps the selection when the type changes", () => {
      expect(change('<p>one [two]</p>', (root, range) => setBlockType(root, range, 'h1')).selected).toBe('two');
    });

    it.each([
      ['<p>o[]ne</p>', 'p'],
      ['<h2>one <b>t[]wo</b></h2>', 'h2'],
      ['<ul><li>o[]ne</li></ul>', 'ul']
    ])("finds the type of the block in '%s'", (content, expected) => {
      expect(blockTypeAt(root, setMarkedContent(root, content))).toBe(expected);
    });

    it("only finds blocks within the root", () => {
      root.innerHTML = '<p><b>one</b></p>';

      expect(topLevelBlockOf(root, root.querySelector('b'))).toBe(root.firstElementChild);
      expect(topLevelBlockOf(root, root)).toBeNull();
      expect(topLevelBlockOf(root, document.body)).toBeNull();
    });
  });

  describe("lists", () => {
    it.each([
      ["creates a list", '<p>o[ne</p><h1>t]wo</h1><p>three</p>', '<ul><li>one</li><li>two</li></ul><p>three</p>'],
      ["merges with the lists around it", '<ul><li>one</li></ul><p>[two]</p><ul><li>three</li></ul>', '<ul><li>one</li><li>two</li><li>three</li></ul>'],
      ["changes the type of a list", '<ol><li>[one]</li><li>two</li></ol>', '<ul><li>one</li><li>two</li></ul>'],
      ["removes an item from the list", '<ul><li>one</li><li>[two]</li></ul>', '<ul><li>one</li></ul><p>two</p>'],
      ["removes the list", '<ul><li>[one</li><li>two]</li></ul>', '<p>one</p><p>two</p>'],
      ["skips other content", '<p>[one</p><hr><p>two]</p>', '<ul><li>one</li></ul><hr><ul><li>two</li></ul>']
    ])("%s", (_, content, expected) => {
      expect(change(content, (root, range) => toggleList(root, range, 'ul')).html).toBe(expected);
    });
  });

  describe("deleting", () => {
    it.each([
      ["within a block", '<p>one [two ]three</p>', '<p>one three</p>'],
      ["and merges the blocks", '<h1>o[ne</h1><p>two</p><p>t]hree</p>', '<h1>ohree</h1>'],
      ["and keeps an empty line", '<p>[one]</p>', '<p><br></p>'],
      ["within a list item", '<ul><li>one [two ]three</li></ul>', '<ul><li>one three</li></ul>'],
      ["and merges the list items", '<ul><li>o[ne</li><li>two</li><li>t]hree</li><li>four</li></ul>', '<ul><li>ohree</li><li>four</li></ul>'],
      ["and keeps a single empty list item", '<ul><li>[one</li><li>two]</li><li>three</li></ul>', '<ul><li><br></li><li>three</li></ul>'],
      ["of list items that are selected from the list", '<ul>[<li>one</li><li>two</li>]<li>three</li></ul>', '<ul><li><br></li><li>three</li></ul>'],
      ["from a paragraph into a list", '<p>o[ne</p><ul><li>t]wo</li><li>three</li></ul>', '<p>owo</p><ul><li>three</li></ul>'],
      ["from a paragraph, and removes the empty list", '<p>o[ne</p><ul><li>two</li><li>t]hree</li></ul>', '<p>ohree</p>'],
      ["from a list into a paragraph", '<ul><li>one</li><li>t[wo</li></ul><p>t]hree</p>', '<ul><li>one</li><li>three</li></ul>'],
      ["from a list into another list", '<ul><li>o[ne</li></ul><ol><li>t]wo</li><li>three</li></ol>', '<ul><li>owo</li></ul><ol><li>three</li></ol>'],
      ["and keeps the caption of an image", '<p>o[ne</p><p>two]</p><figure><img><figcaption>three</figcaption></figure>', '<p>o</p><figure><img><figcaption>three</figcaption></figure>']
    ])("removes the text %s", (_, content, expected) => {
      expect(change(content, deleteRange).html).toBe(expected);
    });
  });

  describe("horizontal line", () => {
    it.each([
      ["splits the block", '<h1>one[]two</h1>', '<h1>one</h1><hr><h1>two</h1>'],
      ["adds a paragraph at the end", '<p>one[]</p>', '<p>one</p><hr><p><br></p>'],
      ["uses the paragraph that is already there", '<p>one[]</p><p>two</p>', '<p>one</p><hr><p>two</p>'],
      ["replaces an empty paragraph", '<p>[]<br></p>', '<hr><p><br></p>'],
      ["replaces the selection", '<p>one[two]three</p>', '<p>one</p><hr><p>three</p>'],
      ["is placed after a list", '<ul><li>o[]ne</li><li>two</li></ul>', '<ul><li>one</li><li>two</li></ul><hr><p><br></p>'],
      ["keeps the caption that is selected", '<figure><img><figcaption>[one]</figcaption></figure>', '<figure><img><figcaption>one</figcaption></figure><hr><p><br></p>']
    ])("%s", (_, content, expected) => {
      expect(change(content, insertHorizontalLine).html).toBe(expected);
    });

    it("places the caret after the line", () => {
      const caret = insertHorizontalLine(root, setMarkedContent(root, '<p>one[]two</p>'));

      expect(caret.collapsed).toBe(true);
      expect(topLevelBlockOf(root, caret.startContainer)).toBe(root.lastElementChild);
    });
  });

  describe("inserting text", () => {
    it.each([
      ["at the caret", '<p>one[]three</p>', '<p>onetwothree</p>'],
      ["instead of the selection", '<p>one[four]three</p>', '<p>onetwothree</p>'],
      ["instead of a selection in multiple blocks", '<p>o[ne</p><p>t]hree</p>', '<p>otwohree</p>'],
      ["in a new paragraph outside of the blocks", '<p>one</p>[]<p>three</p>', '<p>one</p><p>two</p><p>three</p>']
    ])("inserts the text %s", (_, content, expected) => {
      const node = insertText(root, setMarkedContent(root, content), 'two');

      expect(root.innerHTML).toBe(expected);
      expect(node.textContent).toBe('two');
    });
  });

  describe("normalizing", () => {
    it.each([
      ["an empty editor", '', '<p><br></p>'],
      ["text without a block", 'one <b>two</b><p>three</p>', '<p>one <b>two</b></p><p>three</p>'],
      ["a div", '<div>one</div><p>two</p>', '<p>one</p><p>two</p>'],
      ["content that is already normalized", '<p>one</p>\n<hr>\n<ul><li>two</li></ul>', '<p>one</p>\n<hr>\n<ul><li>two</li></ul>']
    ])("normalizes %s", (_, content, expected) => {
      root.innerHTML = content;
      normalizeTopLevelBlocks(root);

      expect(root.innerHTML).toBe(expected);
    });

    it.each(['one [two]', '<div>one [two]</div>'])("keeps the selection of '%s'", (content) => {
      selectRange(setMarkedContent(root, content));
      normalizeTopLevelBlocks(root);

      expect(root.innerHTML).toBe('<p>one two</p>');
      expect(window.getSelection()?.toString()).toBe('two');
    });
  });
});
