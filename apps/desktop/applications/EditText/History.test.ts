// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { selectText } from "@/test/selection";
import { EditorHistory, EditorSnapshot, captureSnapshot, restoreSelection } from "./History";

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

  it("can't redo after a new change", () => {
    history.record(snapshot('one'), null);
    history.undo();
    history.record(snapshot('two'), null);

    expect(history.redo()).toBeNull();
    expect(undoAll()).toEqual(['initial']);
  });

  it("only groups the same kind of changes that quickly follow each other", () => {
    history.record(snapshot('o'), 'insert');
    history.record(snapshot('one'), 'insert');

    vi.advanceTimersByTime(1000);
    history.record(snapshot('one two'), 'insert');
    history.record(snapshot('one tw'), 'delete');

    expect(undoAll()).toEqual(['one two', 'one', 'initial']);
  });

  it("stays at the first entry when there is nothing left to undo", () => {
    history.record(snapshot('one'), null);
    undoAll();

    expect(history.undo()).toBeNull();
    expect(history.redo()?.html).toBe('one');
  });

  it("only updates the selection when the content is the same", () => {
    const selection = { start: { path: [0], offset: 1 }, end: { path: [0], offset: 2 } };

    history.record({ html: 'initial', selection }, null);
    history.record(snapshot('one'), null);

    expect(history.undo()).toEqual({ html: 'initial', selection });
    expect(history.undo()).toBeNull();
  });

  it("limits the number of changes", () => {
    for (let i = 0; i < 250; i++) { history.record(snapshot(`${i}`), null); }

    expect(undoAll()).toHaveLength(199);
  });
});

describe("snapshots", () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = '<p>one</p><p data-selected="">two <b>three</b></p>';
    document.body.append(root, 'outside');
  });

  afterEach(() => { document.body.replaceChildren(); });

  it("restores the content with its selection", () => {
    selectText(root, 'ne', 'th');

    const { html, selection } = captureSnapshot(root);
    expect(html).toBe('<p>one</p><p>two <b>three</b></p>');

    root.innerHTML = html;
    expect(restoreSelection(root, selection)?.toString()).toBe('netwo th');
  });

  it("limits the selection to the content that is left", () => {
    selectText(root, 'ne', 'three');
    const { selection } = captureSnapshot(root);

    root.innerHTML = '<p>one</p><p>two <b>t</b></p>';
    expect(restoreSelection(root, selection)?.toString()).toBe('netwo t');

    root.innerHTML = '<p>one</p>';
    expect(restoreSelection(root, selection)).toBeNull();
  });

  it("ignores a selection that is partly outside of the content", () => {
    selectText(document.body, 'two', 'outside');
    expect(captureSnapshot(root).selection).toBeNull();
  });
});
