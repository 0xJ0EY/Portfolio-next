import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { Application } from "./ApplicationManager";

const Finder = '/Applications/Finder.app';
const Notes = '/Applications/Notes.app';
const Skills = '/Applications/Skills.app';
const Documents = '/Users/joey/Documents/';

describe("ApplicationManager", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 1024 });

    desktop = createDesktop();
    // Always started by the operating system
    desktop.manager.open(Finder);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function runningApplications(): string[] {
    return desktop.manager.listApplications().map(application => application.config().appName);
  }

  function addTextFile(name: string): void {
    const documents = unwrap(desktop.fileSystem.getDirectory(Documents));
    if (!documents) { throw new Error("The documents directory is missing"); }

    desktop.fileSystem.addTextFile(documents, name, 'content', true);
  }

  it("opens an application", () => {
    expect(desktop.manager.open(Skills)).toEqual({ ok: true, value: 1 });
    expect(runningApplications()).toEqual(['Finder.app', 'Skills.app']);
    expect(desktop.windows().map(window => window.title)).toEqual(['Skills']);
  });

  it("reuses the process of an application that is already running", () => {
    const first = desktop.manager.open(Notes);
    const second = desktop.manager.open(Notes);

    expect(second).toEqual(first);
    expect(runningApplications()).toEqual(['Finder.app', 'Notes.app']);
    expect(desktop.windows()).toHaveLength(2);
  });

  it("fails on files that don't exist, or can't be opened", () => {
    expect(desktop.manager.open('/Applications/Unknown.app').ok).toBe(false);
    expect(desktop.manager.open('/bin/ls').ok).toBe(false);
  });

  it.each([
    ["directories", Documents, 'Finder.app', Documents],
    ["text files", `${Documents}libraries.txt`, 'Notes.app', `${Documents}libraries.txt`],
    ["images", '/Users/joey/Trash/Cheems.png', 'Image.app', '/Users/joey/Trash/Cheems.png'],
    ["hyperlinks", '/Users/joey/Desktop/Applications', 'Finder.app', '/Applications/'],
    ["quoted paths", `"${Documents}libraries.txt"`, 'Notes.app', `${Documents}libraries.txt`]
  ])("opens %s with the matching application", (_, path, appName, args) => {
    expect(desktop.manager.open(path).ok).toBe(true);

    const [window] = desktop.windows();
    expect(window.application.config().appName).toBe(appName);
    expect(window.args).toBe(args);
  });

  it("opens files with a space in their name", () => {
    addTextFile('my notes');
    desktop.manager.open(`"${Documents}my notes.txt"`);

    expect(desktop.windows()[0].args).toBe(`${Documents}my notes.txt`);
  });

  // FIXME: Known bug, the path is passed to the application without escaping it, so consecutive spaces and quotes are lost. Replace it.fails with it once fixed.
  it.fails("opens files with consecutive spaces in their name", () => {
    addTextFile('my  notes');
    desktop.manager.open(`"${Documents}my  notes.txt"`);

    expect(desktop.windows()[0].args).toBe(`${Documents}my  notes.txt`);
  });

  it("closes the windows of an application when it is killed", () => {
    const processId = unwrap(desktop.manager.open(Notes)) ?? -1;
    desktop.manager.open(Notes);
    desktop.manager.open(Skills);

    desktop.manager.kill(processId);

    expect(runningApplications()).toEqual(['Finder.app', 'Skills.app']);
    expect(desktop.windows().map(window => window.title)).toEqual(['Skills']);

    // Killing it again shouldn't do anything
    expect(() => desktop.manager.kill(processId)).not.toThrow();
  });

  // FIXME: Known bug, closing the last window quits the application again while it is being killed. Replace it.fails with it once fixed.
  it.fails("only informs an application once that it quits", () => {
    const processId = unwrap(desktop.manager.open(Notes)) ?? -1;
    const on = vi.spyOn(desktop.windows()[0].application, "on");

    desktop.manager.kill(processId);

    expect(on.mock.calls.filter(([event]) => event.kind === 'application-quit')).toHaveLength(1);
  });

  // FIXME: Known bug, kill() only handles processes that did exist. Replace it.fails with it once fixed.
  it.fails("ignores killing a process that never existed", () => {
    expect(() => desktop.manager.kill(99)).not.toThrow();
  });

  it("quits an application once its last window is closed", () => {
    desktop.manager.open(Notes);
    desktop.manager.open(Notes);
    const [first, second] = desktop.windows();

    desktop.compositor.close(first.id);
    expect(runningApplications()).toContain('Notes.app');

    desktop.compositor.close(second.id);
    expect(runningApplications()).not.toContain('Notes.app');
  });

  it("starts from scratch after a reset", () => {
    desktop.manager.open(Notes);
    desktop.manager.reset();

    expect(runningApplications()).toEqual([]);
    expect(desktop.windows()).toEqual([]);
    expect(desktop.manager.open(Finder)).toEqual({ ok: true, value: 0 });
  });

  describe("subscribe", () => {
    it("informs its listeners about changes, until they unsubscribe", () => {
      const listener = vi.fn();
      const unsubscribe = desktop.manager.subscribe(listener);

      desktop.manager.open(Notes);
      expect(listener).toHaveBeenCalledWith({ kind: 'update' });
      expect(listener).toHaveBeenCalledWith({ kind: 'focus', application: desktop.windows()[0].application });

      listener.mockClear();
      unsubscribe();
      desktop.manager.open(Skills);

      expect(listener).not.toHaveBeenCalled();
    });

    // FIXME: Known bug, publishChanges() iterates over the list that is being modified. Replace it.fails with it once fixed.
    it.fails("still informs the other listeners when one unsubscribes during an event", () => {
      const second = vi.fn();
      const unsubscribe = desktop.manager.subscribe(() => { unsubscribe(); });
      desktop.manager.subscribe(second);

      desktop.manager.focus(desktop.manager.listApplications()[0]);

      expect(second).toHaveBeenCalledOnce();
    });
  });

  describe("window events of an application", () => {
    const event = { kind: 'message', message: 'hello' } as const;
    let application: Application;

    beforeEach(() => {
      [application] = desktop.manager.listApplications();
    });

    it("are only sent to the given window", () => {
      const [first, second] = [vi.fn(), vi.fn()];
      application.subscribeToWindowEvents(1, first);
      application.subscribeToWindowEvents(2, second);

      application.sendEventToView(1, event);

      expect(first).toHaveBeenCalledExactlyOnceWith(event);
      expect(second).not.toHaveBeenCalled();
    });

    it("can be sent to all windows", () => {
      const [first, second] = [vi.fn(), vi.fn()];
      const unsubscribe = application.subscribeToWindowEvents(1, first);
      application.subscribeToWindowEvents(2, second);

      application.sendEventToAllViews(event);
      unsubscribe();
      application.sendEventToAllViews(event);

      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(2);
    });

    it("are ignored when nobody listens", () => {
      expect(() => application.sendEventToView(1, event)).not.toThrow();
    });

    // FIXME: Known bug, sendEventToView() and sendEventToAllViews() iterate over the list that is being modified. Replace it.fails with it once fixed.
    it.fails.each([
      ["sendEventToView", () => application.sendEventToView(1, event)],
      ["sendEventToAllViews", () => application.sendEventToAllViews(event)]
    ])("still reach the other listeners when one unsubscribes during %s", (_, send) => {
      const second = vi.fn();
      const unsubscribe = application.subscribeToWindowEvents(1, () => { unsubscribe(); });
      application.subscribeToWindowEvents(1, second);

      send();

      expect(second).toHaveBeenCalledOnce();
    });
  });
});
