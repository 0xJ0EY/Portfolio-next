import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Application } from "@/applications/ApplicationManager";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { Window, WindowCompositor, WindowConfig } from "./WindowCompositor";
import type { WindowEvent } from "./WindowEvents";

const Finder = '/Applications/Finder.app';
// Both open a window of 400 by 400 at 200, 200, every time they are opened
const Notes = '/Applications/Notes.app';
const Image = '/Applications/Image.app';

const UnknownWindowId = 99;

function createConfig(application: Application, config: Partial<WindowConfig> = {}): WindowConfig {
  return { x: 0, y: 0, title: 'Window', args: '', application, generator: () => () => null, ...config };
}

describe("WindowCompositor", () => {
  it("still informs the other listeners when one unsubscribes during an event", () => {
    const { compositor, manager } = createDesktop();
    const [second, third] = [vi.fn(), vi.fn()];

    const unsubscribe = compositor.subscribe(() => { unsubscribe(); });
    compositor.subscribe(second);
    compositor.subscribeWithFilter(evt => evt.event === 'create_window', third);

    manager.open('/Applications/Notes.app');

    expect(second).toHaveBeenCalledWith({ event: 'create_window', windowId: 0 });
    expect(third).toHaveBeenCalledOnce();
  });

  describe("placing windows of the same application", () => {
    let desktop: TestDesktop;

    beforeEach(() => {
      desktop = createDesktop();
    });

    // Notes always opens a window of 400 by 400, at 200, 200
    function openNotes(amount: number): [number, number][] {
      for (let i = 0; i < amount; i++) { desktop.manager.open('/Applications/Notes.app'); }

      return desktop.windows().map(window => [window.x, window.y]);
    }

    it("moves a window when there already is one at the same position", () => {
      expect(openNotes(3)).toEqual([[200, 200], [210, 210], [220, 220]]);
    });

    it("continues at the edge when the window doesn't fit anymore", () => {
      desktop.compositor.setSize(615, 1024);

      expect(openNotes(3)).toEqual([[200, 200], [210, 210], [0, 220]]);
    });

    it("stacks the windows when they are larger than the view", () => {
      desktop.compositor.setSize(300, 300);

      expect(openNotes(4)).toEqual([[200, 200], [0, 0], [0, 0], [0, 0]]);
    });

    it("stacks the windows when all the positions are taken", () => {
      // Only leaves room to move a window vertically, at 0, 10 and 20
      desktop.compositor.setSize(300, 420);

      expect(openNotes(5)).toEqual([[200, 200], [0, 0], [0, 10], [0, 20], [0, 0]]);
    });

    it("still moves a window that exactly fits in the view", () => {
      desktop.compositor.setSize(610, 610);

      expect(openNotes(2)).toEqual([[200, 200], [210, 210]]);
    });

    it("takes the size of the window into account", () => {
      openNotes(1);
      const [{ application }] = desktop.windows();
      desktop.compositor.setSize(520, 520);

      const window = desktop.compositor.open(createConfig(application, { x: 200, y: 200, width: 300, height: 300 }));

      expect([window.x, window.y]).toEqual([210, 210]);
    });

    it("only moves a window when both the coordinates are the same", () => {
      openNotes(1);
      const [{ application }] = desktop.windows();

      const window = desktop.compositor.open(createConfig(application, { x: 500, y: 200 }));

      expect([window.x, window.y]).toEqual([500, 200]);
    });

    it("ignores the windows of other applications", () => {
      desktop.manager.open(Image);

      expect(openNotes(1)).toEqual([[200, 200], [200, 200]]);
    });
  });

  describe("managing windows", () => {
    let desktop: TestDesktop;
    let compositor: WindowCompositor;

    beforeEach(() => {
      desktop = createDesktop();
      compositor = desktop.compositor;
    });

    function open(path: string): Window {
      desktop.manager.open(path);

      return desktop.windows().slice(-1)[0];
    }

    function recordEvents(): WindowEvent[] {
      const events: WindowEvent[] = [];
      compositor.subscribe(evt => { events.push(evt); });

      return events;
    }

    function recordFocusedApplications(): string[] {
      const names: string[] = [];
      desktop.manager.subscribe((event) => {
        if (event.kind === 'focus') { names.push(event.application.config().appName); }
      });

      return names;
    }

    function stack(...windows: Window[]): [number, boolean][] {
      return windows.map(({ order, focused }) => [order, focused]);
    }

    function updated({ id }: Window, moved = false, resized = false): WindowEvent {
      return { event: 'update_window', windowId: id, moved, resized };
    }

    function focused({ id }: Window): WindowEvent[] {
      return [{ event: 'focus_window', windowId: id }, { event: 'update_windows' }];
    }

    describe("subscribe", () => {
      it("only stops informing the listener that unsubscribes", () => {
        const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()];
        compositor.subscribe(first);
        const unsubscribe = compositor.subscribe(second);
        const unsubscribeWithFilter = compositor.subscribeWithFilter(() => true, third);

        unsubscribe();
        const window = open(Notes);
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).not.toHaveBeenCalled();
        expect(third).toHaveBeenCalledTimes(1);

        unsubscribeWithFilter();
        compositor.update(window);
        expect(first).toHaveBeenCalledTimes(2);
        expect(third).toHaveBeenCalledTimes(1);
      });

      it("only passes the events that match the filter", () => {
        const listener = vi.fn();
        compositor.subscribeWithFilter(evt => evt.event === 'update_window', listener);

        const window = open(Notes);
        expect(listener).not.toHaveBeenCalled();

        compositor.update(window);
        expect(listener).toHaveBeenCalledExactlyOnceWith(updated(window));
      });
    });

    describe("open", () => {
      it("places the window on top of the others, and focuses it", () => {
        const applications = recordFocusedApplications();
        const [notes, image] = [open(Notes), open(Image)];

        expect([notes.id, image.id]).toEqual([0, 1]);
        expect(stack(notes, image)).toEqual([[0, false], [1, true]]);
        expect(applications.slice(-1)).toEqual(['Image.app']);
        expect(compositor.getById(image.id)).toBe(image);
      });

      it("has a default size", () => {
        const { application } = open(Notes);
        const window = compositor.open(createConfig(application));

        expect([window.width, window.height]).toEqual([400, 80]);
      });

      it("informs the application about its window", () => {
        const { application } = open(Notes);
        const on = vi.spyOn(application, "on");

        const { id } = compositor.open(createConfig(application));

        expect(on).toHaveBeenCalledExactlyOnceWith({ kind: 'window-open', windowId: id }, { id });
      });

      it("doesn't require an application manager", () => {
        const { application } = open(Notes);
        const standalone = new WindowCompositor();

        const window = standalone.open(createConfig(application));

        expect(standalone.getById(window.id)).toBe(window);
      });
    });

    describe("focus", () => {
      it("moves the window to the top", () => {
        const [notes, image] = [open(Notes), open(Image)];
        const events = recordEvents();
        const applications = recordFocusedApplications();

        compositor.focus(notes.id);

        expect(stack(notes, image)).toEqual([[1, true], [0, false]]);
        expect(events).toEqual(focused(notes));
        expect(applications.slice(-1)).toEqual(['Notes.app']);
      });

      it("ignores a window that is already on top, unless it is forced", () => {
        const notes = open(Notes);
        const events = recordEvents();

        compositor.focus(notes.id);
        expect(events).toEqual([]);

        compositor.focus(notes.id, true);
        expect(events).toEqual(focused(notes));
      });
    });

    it("ignores windows that don't exist", () => {
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const closed = open(Image);
      compositor.close(closed.id);
      const notes = open(Notes);
      const events = recordEvents();

      compositor.focus(UnknownWindowId);
      compositor.update(closed);
      compositor.setBounds(UnknownWindowId, { x: 0 });
      compositor.minimize(UnknownWindowId);
      compositor.maximize(UnknownWindowId);
      compositor.close(UnknownWindowId);
      consoleError.mockRestore();

      expect(events).toEqual([]);
      expect(stack(notes)).toEqual([[0, true]]);
      expect(compositor.getById(UnknownWindowId)).toBeFalsy();
    });

    describe("update", () => {
      it.each([
        [undefined, false, false],
        [{ moved: true }, true, false],
        [{ resized: true }, false, true]
      ])("publishes what has been changed: %o", (options, moved, resized) => {
        const window = open(Notes);
        const events = recordEvents();

        compositor.update(window, options);

        expect(events).toEqual([updated(window, moved, resized)]);
      });

      it.each([
        [{ x: 10 }, true, false],
        [{ y: 10 }, true, false],
        [{ width: 500 }, false, true],
        [{ height: 500 }, false, true],
        [{ x: 10, y: 20, width: 500, height: 600 }, true, true],
        [{ x: 200, y: 200, width: 400, height: 400 }, false, false]
      ])("changes the bounds to %o", (bounds, moved, resized) => {
        const window = open(Notes);
        const events = recordEvents();

        compositor.setBounds(window.id, bounds);

        expect(window).toMatchObject({ x: 200, y: 200, width: 400, height: 400, ...bounds });
        expect(events).toEqual([updated(window, moved, resized)]);
      });
    });

    describe("close", () => {
      it("focuses the previous window of the same application", () => {
        const [first, second, image] = [open(Notes), open(Notes), open(Image)];
        const events = recordEvents();

        compositor.close(second.id);

        expect(events).toEqual([{ event: 'destroy_window', windowId: second.id }, ...focused(first)]);
        expect(stack(image, first)).toEqual([[0, false], [1, true]]);
      });

      it("also publishes the focus when the previous window already is the next one on top", () => {
        const [first, second] = [open(Notes), open(Notes)];
        const events = recordEvents();

        compositor.close(second.id);

        expect(events).toEqual([{ event: 'destroy_window', windowId: second.id }, ...focused(first)]);
        expect(stack(first)).toEqual([[0, true]]);
      });

      it("focuses the window below when it was the last window of the application", () => {
        const [notes, image] = [open(Notes), open(Image)];
        const applications = recordFocusedApplications();

        compositor.close(image.id);

        expect(stack(notes)).toEqual([[0, true]]);
        expect(applications).toEqual(['Notes.app']);
      });

      it("informs the application about its window", () => {
        const { application, id } = open(Notes);
        open(Notes);
        const on = vi.spyOn(application, "on");

        compositor.close(id);

        expect(on).toHaveBeenCalledExactlyOnceWith({ kind: 'window-close', windowId: id }, { id });
      });

      it("focuses Finder when there are no windows left", () => {
        const notes = open(Notes);
        desktop.manager.open(Finder);
        // Keeps the application running, so Finder isn't the only one left
        vi.spyOn(notes.application, "on").mockImplementation(() => {});
        const applications = recordFocusedApplications();

        compositor.close(notes.id);

        expect(applications).toEqual(['Finder.app']);
      });

      it("doesn't focus anything when Finder isn't running either", () => {
        const notes = open(Notes);
        const applications = recordFocusedApplications();

        compositor.close(notes.id);

        expect(applications).toEqual([]);
      });
    });

    describe("minimize and maximize", () => {
      it("focuses another window of the same application", () => {
        const [first, image, second] = [open(Notes), open(Image), open(Notes)];
        const events = recordEvents();

        compositor.minimize(second.id);

        expect(second.minimized).toBe(true);
        expect(stack(image, second, first)).toEqual([[0, false], [1, false], [2, true]]);
        expect(events).toEqual([
          updated(second),
          ...focused(first),
          { event: 'minimize_window', windowId: second.id }
        ]);
      });

      it("also publishes the focus when the other window already is on top", () => {
        const [first, second] = [open(Notes), open(Notes)];
        const events = recordEvents();

        compositor.minimize(first.id);

        expect(stack(first, second)).toEqual([[0, false], [1, true]]);
        expect(events).toEqual([
          updated(first),
          ...focused(second),
          { event: 'minimize_window', windowId: first.id }
        ]);
      });

      it("focuses the highest visible window when the application has none left", () => {
        const [notes, image] = [open(Notes), open(Image)];
        const events = recordEvents();
        const applications = recordFocusedApplications();

        compositor.minimize(image.id);

        expect(stack(notes, image)).toEqual([[0, true], [1, false]]);
        expect(applications).toEqual(['Notes.app']);
        expect(events).toEqual([updated(image), { event: 'minimize_window', windowId: image.id }]);
      });

      it("brings a minimized window back on top", () => {
        const [notes, image] = [open(Notes), open(Image)];
        compositor.minimize(notes.id);
        const events = recordEvents();

        compositor.maximize(notes.id);

        expect(notes.minimized).toBe(false);
        expect(stack(notes, image)).toEqual([[1, true], [0, false]]);
        expect(events).toEqual([
          updated(notes, true, true),
          ...focused(notes),
          { event: 'maximize_window', windowId: notes.id }
        ]);
      });

      it("focuses a window that stayed on top while it was minimized", () => {
        const notes = open(Notes);
        compositor.minimize(notes.id);
        expect(stack(notes)).toEqual([[0, false]]);

        compositor.maximize(notes.id);
        expect(stack(notes)).toEqual([[0, true]]);
      });

      it("lists the minimized windows", () => {
        const [first, , third] = [open(Notes), open(Image), open(Notes)];
        expect(compositor.listMinimizedWindows()).toEqual([]);

        compositor.minimize(first.id);
        compositor.minimize(third.id);
        expect(compositor.listMinimizedWindows()).toEqual([first, third]);

        compositor.maximize(first.id);
        expect(compositor.listMinimizedWindows()).toEqual([third]);
      });
    });

    describe("alert and prompt", () => {
      it("shows an alert until it is resolved", async () => {
        const window = open(Notes);
        const events = recordEvents();

        const alert = compositor.alert(window.id, 'Saved');
        expect(window.action).toMatchObject({ action: 'alert', alert: 'Saved' });
        expect(events).toEqual([updated(window)]);

        if (window.action?.action === 'alert') { window.action.resolve(); }
        await expect(alert).resolves.toBeUndefined();

        expect(window.action).toBeNull();
        expect(events).toEqual([updated(window), updated(window)]);
      });

      it("shows a prompt until it is answered", async () => {
        const window = open(Notes);
        const events = recordEvents();

        const prompt = compositor.prompt(window.id, 'Name?', 'Untitled');
        expect(window.action).toMatchObject({ action: 'prompt', prompt: 'Name?', defaultValue: 'Untitled' });
        expect(events).toEqual([updated(window)]);

        if (window.action?.action === 'prompt') { window.action.resolve('Groceries'); }
        await expect(prompt).resolves.toBe('Groceries');

        expect(window.action).toBeNull();
        expect(events).toEqual([updated(window), updated(window)]);
      });

      it.each([
        ["an alert", (id: number) => compositor.alert(id, 'Saved')],
        ["a prompt", (id: number) => compositor.prompt(id, 'Name?')]
      ])("rejects %s when the window is closed", async (_, show) => {
        const window = open(Notes);
        const result = show(window.id);

        compositor.close(window.id);

        await expect(result).rejects.toBe('Window has been closed by user');
        expect(window.action).toBeNull();
      });

      it("fails for a window that doesn't exist", async () => {
        await expect(compositor.alert(UnknownWindowId, 'Saved')).rejects.toThrow('Window node not found');
        await expect(compositor.prompt(UnknownWindowId, 'Name?')).rejects.toThrow('Window node not found');
      });
    });

    it("starts from scratch after a reset", () => {
      const { application } = open(Notes);
      open(Image);
      const events = recordEvents();

      compositor.reset();
      expect(compositor.getById(1)).toBeFalsy();

      const window = compositor.open(createConfig(application));
      expect(window.id).toBe(0);
      expect(stack(window)).toEqual([[0, true]]);
      expect(events).toEqual([]);
    });
  });
});
