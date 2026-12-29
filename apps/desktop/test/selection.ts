function findText(root: Node, text: string): { node: Text, offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const offset = (node.textContent ?? '').indexOf(text);
    if (offset >= 0) { return { node: node as Text, offset }; }
  }

  throw new Error(`Could not find the text "${text}"`);
}

// Uses the given HTML as content of the root, with [ and ] as the start and the end of the returned range
export function setMarkedContent(root: HTMLElement, html: string): Range {
  root.innerHTML = html;

  const range = document.createRange();

  const start = findText(root, '[');
  range.setStart(start.node, start.offset);
  start.node.deleteData(start.offset, 1);

  const end = findText(root, ']');
  range.setEnd(end.node, end.offset);
  end.node.deleteData(end.offset, 1);

  // The range is live, so it's moved to the parent when its text node is removed
  for (const { node } of [start, end]) {
    if (node.length === 0) { node.remove(); }
  }

  return range;
}

export function selectRange(range: Range): void {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

// Selects everything from the start of the first text, until the end of the last text
export function selectText(root: HTMLElement, first: string, last: string = first): void {
  const start = findText(root, first);
  const end = findText(root, last);

  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + last.length);

  selectRange(range);
}

export function placeCaret(root: HTMLElement, text: string, position: 'before' | 'after'): void {
  const { node, offset } = findText(root, text);

  const range = document.createRange();
  range.setStart(node, position === 'before' ? offset : offset + text.length);
  range.collapse(true);

  selectRange(range);
}
