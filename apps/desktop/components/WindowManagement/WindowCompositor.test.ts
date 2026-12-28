import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDesktop, TestDesktop } from "@/test/desktop";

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
  });
});
