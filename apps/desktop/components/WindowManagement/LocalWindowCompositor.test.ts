import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDesktop, TestDesktop } from "@/test/desktop";
import type { LocalWindowCompositor } from "./LocalWindowCompositor";
import type { Window } from "./WindowCompositor";
import type { WindowEvent } from "./WindowEvents";

describe("LocalWindowCompositor", () => {
  let desktop: TestDesktop;
  let notes: Window;
  let image: Window;
  let local: LocalWindowCompositor;

  beforeEach(() => {
    desktop = createDesktop();
    desktop.manager.open('/Applications/Notes.app');
    desktop.manager.open('/Applications/Image.app');

    [notes, image] = desktop.windows();
    local = notes.application.compositor;
  });

  // The windows are numbered, so the next window that will be opened gets this id
  const nextWindowId = 2;

  it.each([
    ["subscribe", (handler: (evt: WindowEvent) => void) => local.subscribe(nextWindowId, handler)],
    ["subscribeWithFilter", (handler: (evt: WindowEvent) => void) => local.subscribeWithFilter(nextWindowId, () => true, handler)]
  ])("%s only passes the events of the given window", (_, subscribe) => {
    const events: WindowEvent[] = [];
    const unsubscribe = subscribe(evt => { events.push(evt); });

    desktop.manager.open('/Applications/Notes.app');
    desktop.compositor.update(image);
    desktop.compositor.minimize(nextWindowId);
    desktop.compositor.maximize(nextWindowId);

    expect(events).toEqual([
      { event: 'create_window', windowId: nextWindowId },
      { event: 'update_window', windowId: nextWindowId, moved: false, resized: false },
      { event: 'minimize_window', windowId: nextWindowId },
      { event: 'update_window', windowId: nextWindowId, moved: true, resized: true },
      { event: 'focus_window', windowId: nextWindowId },
      { event: 'maximize_window', windowId: nextWindowId }
    ]);

    unsubscribe();
    desktop.compositor.minimize(nextWindowId);
    expect(events).toHaveLength(6);
  });

  it("only passes the events that also match the filter", () => {
    const handler = vi.fn();
    local.subscribeWithFilter(notes.id, evt => evt.event === 'focus_window', handler);

    local.update(notes);
    desktop.compositor.focus(notes.id);
    desktop.compositor.focus(image.id);

    expect(handler).toHaveBeenCalledExactlyOnceWith({ event: 'focus_window', windowId: notes.id });
  });

  it("only updates the windows of its own application", () => {
    const listener = vi.fn();
    desktop.compositor.subscribe(listener);

    local.update(image);
    expect(listener).not.toHaveBeenCalled();

    local.update(notes);
    expect(listener).toHaveBeenCalledExactlyOnceWith({ event: 'update_window', windowId: notes.id, moved: false, resized: false });
  });

  it("only closes the windows of its own application", () => {
    local.close(image.id);
    expect(desktop.windows()).toEqual([notes, image]);

    local.close(notes.id);
    expect(desktop.windows()).toEqual([image]);
    expect(local.getById(notes.id)).toBeNull();
  });

  it("only knows the windows of its own application", () => {
    expect(local.getById(notes.id)).toBe(notes);
    expect(local.getById(image.id)).toBeNull();
  });
});
