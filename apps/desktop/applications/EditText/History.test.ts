// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectRange, selectText } from "@/test/selection";
import { captureSnapshot, EditorHistory, EditorSnapshot, restoreSelection } from "./History";

function snapshot(html: string): EditorSnapshot {
  return { html, selection: null };
}

describe("EditorHistory", () => {
  let history: EditorHistory;

  beforeEach(() => {
    vi.useFakeTimers();

    history = new EditorHistory();
    history.reset(snapshot('initial'));
  });

  afterEach(() => { vi.useRealTimers(); });

  function undoAll(): string[] {
    const entries: string[] = [];
    for (let entry = history.undo(); entry; entry = history.undo()) { entries.push(entry.html); }

    return entries;
  }

  it("has nothing to undo or redo without changes", () => {
    expect(history.undo()).toBeNull();
    expect(history.redo()).toBeNull();
  });

  it("goes back and forth between the changes", () => {
    history.record(snapshot('one'), null);
    history.record(snapshot('two'), null);

    expect(history.undo()?.html).toBe('one');
    expect(history.undo()?.html).toBe('initial');
    expect(history.undo()).toBeNull();

    expect(history.redo()?.html).toBe('one');
    expect(history.redo()?.html).toBe('two');
    expect(history.redo()).toBeNull();
  });

  it("can't redo after a new change", () => {
    history.record(snapshot('one'), null);
    history.undo();
    history.record(snapshot('two'), null);

    expect(history.redo()).toBeNull();
    expect(undoAll()).toEqual(['initial']);
  });

  it("groups changes that quickly follow each other", () => {
    history.record(snapshot('o'), 'insert');
    history.record(snapshot('on'), 'insert');
    history.record(snapshot('one'), 'insert');

    expect(undoAll()).toEqual(['initial']);
    expect(history.redo()?.html).toBe('one');
  });

  it("doesn't group after a pause", () => {
    history.record(snapshot('one'), 'insert');
    vi.advanceTimersByTime(1000);
    history.record(snapshot('one two'), 'insert');

    expect(undoAll()).toEqual(['one', 'initial']);
  });

  it("doesn't group different kinds of changes", () => {
    history.record(snapshot('one'), 'insert');
    history.record(snapshot('on'), 'delete');

    expect(undoAll()).toEqual(['one', 'initial']);
  });

  it("only updates the selection when the content is the same", () => {
    const selection = { start: { path: [0], offset: 1 }, end: { path: [0], offset: 1 } };

    history.record({ html: 'initial', selection }, null);
    expect(history.undo()).toBeNull();

    history.record(snapshot('one'), null);
    expect(history.undo()).toEqual({ html: 'initial', selection });
  });

  it("limits the number of changes", () => {
    for (let i = 0; i < 250; i++) { history.record(snapshot(`${i}`), null); }

    const entries = undoAll();
    expect(entries).toHaveLength(199);
    expect(entries.at(-1)).toBe('50');
  });
});

describe("snapshots", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = '<p>one</p><p>two <b>three</b></p>';
    document.body.appendChild(root);
  });

  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    root.remove();
  });

  it("restores the selection in the same content", () => {
    selectText(root, 'ne', 'thr');
    const { html, selection } = captureSnapshot(root);

    root.innerHTML = html;
    expect(restoreSelection(root, selection)?.toString()).toBe('netwo thr');
  });

  it("doesn't have a selection when it's outside of the root", () => {
    const range = document.createRange();
    range.selectNode(root);
    selectRange(range);

    expect(captureSnapshot(root).selection).toBeNull();
    expect(restoreSelection(root, null)).toBeNull();
  });

  it("limits the selection to the content that is left", () => {
    selectText(root, 'one');
    const { selection } = captureSnapshot(root);

    root.innerHTML = '<p>o</p>';
    expect(restoreSelection(root, selection)?.toString()).toBe('o');

    root.innerHTML = '';
    expect(restoreSelection(root, selection)).toBeNull();
  });

  it("doesn't store which figure is selected", () => {
    root.innerHTML = '<hr data-selected="">';

    expect(captureSnapshot(root).html).toBe('<hr>');
    expect(root.innerHTML).toBe('<hr data-selected="">');
  });
});
