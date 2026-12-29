type SerializedPoint = { path: number[], offset: number };
type SerializedSelection = { start: SerializedPoint, end: SerializedPoint };

export type EditorSnapshot = {
  html: string,
  selection: SerializedSelection | null
};

const MaxEntries = 200;
const GroupingWindowMs = 1000;
const TransientAttributes = ['data-selected'];

function pathTo(root: Node, node: Node): number[] | null {
  const path: number[] = [];
  let current = node;

  while (current !== root) {
    const parent = current.parentNode;
    if (!parent) { return null; }

    path.unshift(Array.prototype.indexOf.call(parent.childNodes, current));
    current = parent;
  }

  return path;
}

function nodeAt(root: Node, path: number[]): Node | null {
  let current: Node | undefined = root;

  for (const index of path) {
    current = current?.childNodes[index];
    if (!current) { return null; }
  }

  return current;
}

function serializePoint(root: Node, node: Node, offset: number): SerializedPoint | null {
  const path = pathTo(root, node);
  return path ? { path, offset } : null;
}

function maxOffset(node: Node): number {
  return node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '').length : node.childNodes.length;
}

function serializeSelection(root: HTMLElement): SerializedSelection | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) { return null; }

  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) { return null; }

  const start = serializePoint(root, range.startContainer, range.startOffset);
  const end = serializePoint(root, range.endContainer, range.endOffset);

  return start && end ? { start, end } : null;
}

export function restoreSelection(root: HTMLElement, selection: SerializedSelection | null): Range | null {
  if (!selection) { return null; }

  const start = nodeAt(root, selection.start.path);
  const end = nodeAt(root, selection.end.path);
  if (!start || !end) { return null; }

  const range = document.createRange();
  range.setStart(start, Math.min(selection.start.offset, maxOffset(start)));
  range.setEnd(end, Math.min(selection.end.offset, maxOffset(end)));

  return range;
}

export function captureSnapshot(root: HTMLElement): EditorSnapshot {
  root.normalize();

  const clone = root.cloneNode(true) as HTMLElement;

  for (const attribute of TransientAttributes) {
    clone.querySelectorAll(`[${attribute}]`).forEach(element => element.removeAttribute(attribute));
  }

  return { html: clone.innerHTML, selection: serializeSelection(root) };
}

export class EditorHistory {
  private entries: EditorSnapshot[] = [];
  private index = -1;
  private lastGroup: string | null = null;
  private lastRecordedAt = 0;

  public reset(snapshot: EditorSnapshot): void {
    this.entries = [snapshot];
    this.index = 0;
    this.lastGroup = null;
  }

  public record(snapshot: EditorSnapshot, group: string | null): void {
    const current = this.entries[this.index];

    if (current?.html === snapshot.html) {
      this.entries[this.index] = { ...current, selection: snapshot.selection };
      return;
    }

    const now = Date.now();
    const isAtNewestEntry = this.index === this.entries.length - 1;
    const continuesGroup = group !== null && group === this.lastGroup && now - this.lastRecordedAt < GroupingWindowMs;

    // Drop everything that could have been redone
    this.entries = this.entries.slice(0, this.index + 1);

    if (continuesGroup && isAtNewestEntry && this.index > 0) {
      this.entries[this.index] = snapshot;
    } else {
      this.entries.push(snapshot);
      if (this.entries.length > MaxEntries) { this.entries.shift(); }
      this.index = this.entries.length - 1;
    }

    this.lastGroup = group;
    this.lastRecordedAt = now;
  }

  public undo(): EditorSnapshot | null {
    if (this.index <= 0) { return null; }

    this.index--;
    this.lastGroup = null;

    return this.entries[this.index];
  }

  public redo(): EditorSnapshot | null {
    if (this.index >= this.entries.length - 1) { return null; }

    this.index++;
    this.lastGroup = null;

    return this.entries[this.index];
  }
}
