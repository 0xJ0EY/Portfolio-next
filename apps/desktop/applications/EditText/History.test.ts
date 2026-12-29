import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorHistory, EditorSnapshot } from "./History";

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

  it("limits the number of changes", () => {
    for (let i = 0; i < 250; i++) { history.record(snapshot(`${i}`), null); }

    expect(undoAll()).toHaveLength(199);
  });
});
