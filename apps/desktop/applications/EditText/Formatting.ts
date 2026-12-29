export type InlineTag = 'b' | 'i' | 'u' | 'a';
export type BlockTag = 'p' | 'h1' | 'h2' | 'h3';
export type ListTag = 'ul' | 'ol';

export const SplittableBlocks = ['p', 'h1', 'h2', 'h3'];
const ListTags = ['ul', 'ol'];
const FormatTags: InlineTag[] = ['b', 'i', 'u', 'a'];
const InlineTagNames = ['b', 'i', 'u', 'a', 'br', 'span', 'font'];

type Markers = { start: HTMLElement, end: HTMLElement };

const MarkerAttribute = 'data-range-marker';

function tagName(node: Node): string {
  return node instanceof Element ? node.tagName.toLowerCase() : '';
}

export function isInlineNode(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE || InlineTagNames.includes(tagName(node));
}

function isWhitespaceText(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length === 0;
}

function isEmptyText(node: Node): node is Text {
  return node instanceof Text && node.length === 0;
}

function isBlankElement(element: Element): boolean {
  return (element.textContent ?? '').trim().length === 0 && !element.querySelector('img, video');
}

function ensureLineBox(element: Element): void {
  if (isBlankElement(element) && !element.querySelector('br')) { element.appendChild(document.createElement('br')); }
}

function hostOf(node: Node, root: HTMLElement): HTMLElement {
  const element = node instanceof Element ? node : node.parentElement;
  const host = element?.closest<HTMLElement>('[contenteditable="true"]');

  return host && root.contains(host) ? host : root;
}

function formatAncestors(node: Node, tag: string, root: HTMLElement): Element[] {
  const host = hostOf(node, root);
  const ancestors: Element[] = [];
  let current = node instanceof Element ? node : node.parentElement;

  while (current && current !== host && host.contains(current)) {
    if (tagName(current) === tag) { ancestors.push(current); }
    current = current.parentElement;
  }

  return ancestors;
}

export function topLevelBlockOf(root: HTMLElement, node: Node | null): Element | null {
  if (!node || node === root || !root.contains(node)) { return null; }

  let current: Node = node;
  while (current.parentNode && current.parentNode !== root) { current = current.parentNode; }

  return current instanceof Element ? current : null;
}

function insertMarkers(range: Range): Markers {
  const start = document.createElement('span');
  const end = document.createElement('span');
  start.setAttribute(MarkerAttribute, '');
  end.setAttribute(MarkerAttribute, '');

  const endPoint = range.cloneRange();
  endPoint.collapse(false);
  endPoint.insertNode(end);

  const startPoint = range.cloneRange();
  startPoint.collapse(true);
  startPoint.insertNode(start);

  return { start, end };
}

function rangeAroundMarkers({ start, end }: Markers): Range {
  const range = document.createRange();
  range.setStartBefore(start);
  range.setEndAfter(end);

  return range;
}

function rangeFromMarkers({ start, end }: Markers): Range {
  const range = document.createRange();
  range.setStartAfter(start);
  range.setEndBefore(end);

  start.remove();
  end.remove();

  return range;
}

function textNodesWithin(range: Range, root: HTMLElement): Text[] {
  const container = range.commonAncestorContainer;
  const walkerRoot = container.nodeType === Node.TEXT_NODE ? container.parentNode ?? container : container;
  const walker = document.createTreeWalker(walkerRoot, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;

    if (text.length === 0 || text.parentNode === root || !range.intersectsNode(text)) { continue; }
    if (text === range.startContainer && range.startOffset >= text.length) { continue; }
    if (text === range.endContainer && range.endOffset === 0) { continue; }

    nodes.push(text);
  }

  return nodes;
}

function unwrap(element: Element): void {
  element.replaceWith(...Array.from(element.childNodes));
}

function replaceTag(element: Element, tag: string): Element {
  const replacement = document.createElement(tag);
  replacement.append(...Array.from(element.childNodes));
  element.replaceWith(replacement);

  return replacement;
}

function splitAtMarker(element: Element, marker: Element): void {
  const tail = document.createRange();
  tail.setStartBefore(marker);
  tail.setEnd(element, element.childNodes.length);

  const clone = element.cloneNode(false) as Element;
  clone.appendChild(tail.extractContents());
  element.after(clone);
}

function isMarker(node: Node | null): boolean {
  return node instanceof Element && node.hasAttribute(MarkerAttribute);
}

function hasSameAttributes(first: Element, second: Element): boolean {
  if (first.attributes.length !== second.attributes.length) { return false; }
  return Array.from(first.attributes).every(attribute => second.getAttribute(attribute.name) === attribute.value);
}

function mergeAdjacentInline(root: HTMLElement, tag: InlineTag): void {
  for (const element of Array.from(root.querySelectorAll(tag))) {
    if (!element.isConnected) { continue; }

    let between: Node[] = [];
    let next = element.nextSibling;

    while (next) {
      if (isMarker(next)) {
        between.push(next);
        next = next.nextSibling;
        continue;
      }

      // Placing the markers splits the text, which can leave empty nodes in between the elements
      if (isEmptyText(next)) {
        const empty = next;
        next = next.nextSibling;
        empty.remove();
        continue;
      }

      if (!(next instanceof Element) || tagName(next) !== tag || !hasSameAttributes(element, next)) { break; }

      element.append(...between, ...Array.from(next.childNodes));
      between = [];

      const merged = next;
      next = next.nextSibling;
      merged.remove();
    }
  }
}

function removeEmptyInline(root: HTMLElement, tag: InlineTag): void {
  root.querySelectorAll(tag).forEach(element => {
    if ((element.textContent ?? '').length === 0 && !element.querySelector('br, img, video')) { element.remove(); }
  });
}

export function isRangeFormatted(root: HTMLElement, range: Range, tag: InlineTag): boolean {
  if (range.collapsed) { return formatAncestors(range.startContainer, tag, root).length > 0; }

  const nodes = textNodesWithin(range, root);
  return nodes.length > 0 && nodes.every(node => formatAncestors(node, tag, root).length > 0);
}

export function applyInline(root: HTMLElement, range: Range, tag: InlineTag, attributes: Record<string, string> = {}): Range {
  const markers = insertMarkers(range);

  for (const text of textNodesWithin(rangeAroundMarkers(markers), root)) {
    if (formatAncestors(text, tag, root).length > 0) { continue; }

    const wrapper = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => wrapper.setAttribute(name, value));

    text.replaceWith(wrapper);
    wrapper.appendChild(text);
  }

  mergeAdjacentInline(root, tag);

  return rangeFromMarkers(markers);
}

export function removeInline(root: HTMLElement, range: Range, tag: InlineTag): Range {
  const markers = insertMarkers(range);

  for (const marker of [markers.start, markers.end]) {
    const outermost = formatAncestors(marker, tag, root).pop();
    if (outermost) { splitAtMarker(outermost, marker); }
  }

  for (const text of textNodesWithin(rangeAroundMarkers(markers), root)) {
    formatAncestors(text, tag, root).forEach(unwrap);
  }

  const result = rangeFromMarkers(markers);
  removeEmptyInline(root, tag);

  return result;
}

export function toggleInline(root: HTMLElement, range: Range, tag: InlineTag): Range {
  return isRangeFormatted(root, range, tag) ? removeInline(root, range, tag) : applyInline(root, range, tag);
}

export function setLink(root: HTMLElement, range: Range, href: string): Range {
  return applyInline(root, removeInline(root, range, 'a'), 'a', { href });
}

// The contents of a range don't include the elements around it, so add the list and the formatting that apply to the whole range
export function cloneFormattedContents(root: HTMLElement, range: Range): DocumentFragment {
  const container = range.commonAncestorContainer;
  const contents = range.cloneContents();

  function wrapContents(element: Element): void {
    const wrapper = element.cloneNode(false) as Element;
    wrapper.appendChild(contents);
    contents.appendChild(wrapper);
  }

  if (container instanceof Element && ListTags.includes(tagName(container))) { wrapContents(container); }

  for (const tag of FormatTags) {
    const [element] = formatAncestors(container, tag, root);
    if (element) { wrapContents(element); }
  }

  return contents;
}

// Formats that already apply to the node are removed from the content, so they won't be nested when it's inserted there
export function removeNestedFormats(root: HTMLElement, node: Node, content: HTMLElement): void {
  for (const tag of FormatTags) {
    if (formatAncestors(node, tag, root).length > 0) { content.querySelectorAll(tag).forEach(unwrap); }
  }
}

function selectedBlocks(root: HTMLElement, range: Range): Element[] {
  return Array.from(root.children).filter(child => range.intersectsNode(child));
}

function selectedListItems(list: Element, range: Range): Element[] {
  return Array.from(list.children).filter(item => range.intersectsNode(item));
}

function liftListItems(list: Element, items: Element[], tag: string): void {
  if (items.length === 0) { return; }

  const children = Array.from(list.children);
  const remaining = children.slice(children.indexOf(items[items.length - 1]) + 1);

  const blocks = items.map(item => {
    const block = document.createElement(tag);
    block.append(...Array.from(item.childNodes));
    ensureLineBox(block);
    item.remove();

    return block;
  });

  list.after(...blocks);

  if (remaining.length > 0) {
    const rest = document.createElement(tagName(list));
    rest.append(...remaining);
    blocks[blocks.length - 1].after(rest);
  }

  if (list.children.length === 0) { list.remove(); }
}

function mergeAdjacentLists(list: Element): void {
  const tag = tagName(list);
  let target = list;

  const previous = target.previousElementSibling;
  if (previous && tagName(previous) === tag) {
    previous.append(...Array.from(target.children));
    target.remove();
    target = previous;
  }

  const next = target.nextElementSibling;
  if (next && tagName(next) === tag) {
    target.append(...Array.from(next.children));
    next.remove();
  }
}

export function setBlockType(root: HTMLElement, range: Range, tag: BlockTag): Range {
  const markers = insertMarkers(range);
  const markerRange = rangeAroundMarkers(markers);

  const plan = selectedBlocks(root, markerRange).map(block => ({
    block,
    items: ListTags.includes(tagName(block)) ? selectedListItems(block, markerRange) : []
  }));

  for (const { block, items } of plan) {
    const name = tagName(block);

    if (SplittableBlocks.includes(name) && name !== tag) { replaceTag(block, tag); }
    if (ListTags.includes(name)) { liftListItems(block, items, tag); }
  }

  return rangeFromMarkers(markers);
}

export function toggleList(root: HTMLElement, range: Range, tag: ListTag): Range {
  const markers = insertMarkers(range);
  const markerRange = rangeAroundMarkers(markers);

  const blocks = selectedBlocks(root, markerRange);
  const isAlreadyList = blocks.length > 0 && blocks.every(block => tagName(block) === tag);

  if (isAlreadyList) {
    const plan = blocks.map(list => ({ list, items: selectedListItems(list, markerRange) }));
    plan.forEach(({ list, items }) => liftListItems(list, items, 'p'));

    return rangeFromMarkers(markers);
  }

  let run: Element[] = [];

  function flushRun(): void {
    if (run.length === 0) { return; }

    const list = document.createElement(tag);
    run[0].before(list);

    for (const block of run) {
      const item = document.createElement('li');
      item.append(...Array.from(block.childNodes));
      ensureLineBox(item);
      list.appendChild(item);
      block.remove();
    }

    mergeAdjacentLists(list);
    run = [];
  }

  for (const block of blocks) {
    const name = tagName(block);

    if (SplittableBlocks.includes(name)) {
      run.push(block);
      continue;
    }

    flushRun();

    if (ListTags.includes(name)) { mergeAdjacentLists(replaceTag(block, tag)); }
  }

  flushRun();

  return rangeFromMarkers(markers);
}

export function blockTypeAt(root: HTMLElement, range: Range): string {
  const node = range.startContainer === root ? root.childNodes[range.startOffset] ?? null : range.startContainer;
  const block = topLevelBlockOf(root, node);

  return block ? tagName(block) : '';
}

// The block that directly contains the text, which is the item when the text is in a list
function textBlockOf(root: HTMLElement, node: Node): Element | null {
  const block = topLevelBlockOf(root, node);
  if (!block) { return null; }

  if (ListTags.includes(tagName(block))) {
    const element = node instanceof Element ? node : node.parentElement;
    return element?.closest('li') ?? null;
  }

  return SplittableBlocks.includes(tagName(block)) ? block : null;
}

// Complete items can be selected from the list itself, so move the range into those items
function moveRangeIntoListItems(range: Range): void {
  const first = range.startContainer.childNodes[range.startOffset];
  const last = range.endContainer.childNodes[range.endOffset - 1];

  if (first && tagName(first) === 'li') { range.setStart(first, 0); }
  if (last && tagName(last) === 'li') { range.setEnd(last, last.childNodes.length); }
}

function mergeTextBlocks(target: Element, source: Element): void {
  const list = source.parentElement;

  target.append(...Array.from(source.childNodes));
  source.remove();

  if (list && ListTags.includes(tagName(list)) && list.children.length === 0) { list.remove(); }
}

export function deleteRange(root: HTMLElement, range: Range): Range {
  if (!range.collapsed) { moveRangeIntoListItems(range); }

  const { startContainer, startOffset } = range;
  const startBlock = textBlockOf(root, range.startContainer);
  const endBlock = textBlockOf(root, range.endContainer);

  range.deleteContents();

  const canMerge = startBlock && endBlock && endBlock.isConnected && !startBlock.contains(endBlock) && !endBlock.contains(startBlock);
  if (canMerge) { mergeTextBlocks(startBlock, endBlock); }

  if (startBlock?.isConnected) { ensureLineBox(startBlock); }

  // Deleting content from multiple blocks moves the range in between those blocks, instead of where the selection started
  range.setStart(startContainer, startOffset);
  range.collapse(true);

  return range;
}

function caretAtStartOf(element: Element): Range {
  const range = document.createRange();
  range.selectNodeContents(ListTags.includes(tagName(element)) ? element.firstElementChild ?? element : element);
  range.collapse(true);

  return range;
}

function insertLineAt(root: HTMLElement, line: Element, node: Node, offset: number): void {
  const block = topLevelBlockOf(root, node);

  if (!block) {
    root.insertBefore(line, node === root ? root.childNodes[offset] ?? null : null);
    return;
  }

  if (!SplittableBlocks.includes(tagName(block))) {
    block.after(line);
    return;
  }

  const tail = document.createRange();
  tail.setStart(node, offset);
  tail.setEnd(block, block.childNodes.length);

  const rest = document.createElement(tagName(block));
  rest.appendChild(tail.extractContents());

  block.after(line);

  if (!isBlankElement(rest)) { line.after(rest); }
  if (isBlankElement(block)) { block.remove(); }
}

// Replaces the selection with a horizontal line, splitting the block if needed, and returns the caret position after the line
export function insertHorizontalLine(root: HTMLElement, range: Range): Range {
  const { startContainer, startOffset } = range;
  const startBlock = topLevelBlockOf(root, startContainer);
  const endBlock = topLevelBlockOf(root, range.endContainer);

  // A selection inside of a figure is its caption, which should be left untouched
  if (!range.collapsed && !(startBlock && tagName(startBlock) === 'figure')) {
    range.deleteContents();

    const isEmptied = endBlock && endBlock !== startBlock && SplittableBlocks.includes(tagName(endBlock)) && isBlankElement(endBlock);
    if (isEmptied) { endBlock.remove(); }
  }

  const line = document.createElement('hr');
  insertLineAt(root, line, startContainer, startOffset);

  const next = line.nextElementSibling;
  if (next && (SplittableBlocks.includes(tagName(next)) || ListTags.includes(tagName(next)))) { return caretAtStartOf(next); }

  const paragraph = document.createElement('p');
  ensureLineBox(paragraph);
  line.after(paragraph);

  return caretAtStartOf(paragraph);
}

export function insertText(root: HTMLElement, range: Range, text: string): Text {
  const collapsed = range.collapsed ? range : deleteRange(root, range);
  const node = document.createTextNode(text);

  if (collapsed.startContainer === root) {
    const paragraph = document.createElement('p');
    paragraph.appendChild(node);
    root.insertBefore(paragraph, root.childNodes[collapsed.startOffset] ?? null);

    return node;
  }

  collapsed.insertNode(node);

  return node;
}

function wrapTopLevelInline(root: HTMLElement): void {
  let paragraph: HTMLElement | null = null;

  for (const node of Array.from(root.childNodes)) {
    if (!isInlineNode(node) || (isWhitespaceText(node) && !paragraph)) {
      paragraph = null;
      continue;
    }

    if (!paragraph) {
      paragraph = document.createElement('p');
      node.before(paragraph);
    }

    paragraph.appendChild(node);
  }
}

// Browsers can leave text, line breaks, divs or nothing at all directly in the editor after an edit,
// while all the formatting relies on the content being inside of blocks.
export function normalizeTopLevelBlocks(root: HTMLElement): void {
  const children = Array.from(root.childNodes);
  const isNormalized = root.firstElementChild !== null && children.every(node => isWhitespaceText(node) || (!isInlineNode(node) && tagName(node) !== 'div'));

  if (isNormalized) { return; }

  const selection = window.getSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const hasSelection = range !== null && root.contains(range.startContainer) && root.contains(range.endContainer);
  const saved = hasSelection ? { start: range.startContainer, startOffset: range.startOffset, end: range.endContainer, endOffset: range.endOffset } : null;

  const replacements = new Map<Node, Node>();
  children.filter(child => tagName(child) === 'div').forEach(div => replacements.set(div, replaceTag(div as Element, 'p')));

  wrapTopLevelInline(root);

  if (!root.firstElementChild) {
    const paragraph = document.createElement('p');
    ensureLineBox(paragraph);
    root.appendChild(paragraph);
  }

  if (!selection || !saved) { return; }

  function resolvePoint(node: Node, offset: number): { node: Node, offset: number } {
    if (node !== root) { return { node: replacements.get(node) ?? node, offset }; }

    const child = children[offset];
    const target = child ? replacements.get(child) ?? child : null;

    if (!target) {
      const last = root.lastElementChild ?? root;
      return { node: last, offset: isBlankElement(last) ? 0 : last.childNodes.length };
    }

    const parent = target.parentNode ?? root;
    if (parent === root && target instanceof Element) { return { node: target, offset: 0 }; }

    return { node: parent, offset: Array.from(parent.childNodes).indexOf(target as ChildNode) };
  }

  const start = resolvePoint(saved.start, saved.startOffset);
  const end = resolvePoint(saved.end, saved.endOffset);

  const restored = document.createRange();
  restored.setStart(start.node, start.offset);
  restored.setEnd(end.node, end.offset);

  selection.removeAllRanges();
  selection.addRange(restored);
}
