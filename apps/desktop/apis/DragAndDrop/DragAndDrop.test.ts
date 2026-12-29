import { describe, expect, it, vi } from "vitest";
import { DragAndDropListener, DragAndDropService } from "./DragAndDrop";

describe("DragAndDropService", () => {
  const files = { nodes: [] };

  it("informs the listeners about every step of a session", () => {
    const service = new DragAndDropService();
    const listener = vi.fn();
    service.subscribe(listener);

    const session = service.start(files, 1, 2);
    session.move(3, 4);
    session.drop(5, 6);

    expect(listener.mock.calls).toEqual([
      [{ action: "start", files, x: 1, y: 2 }],
      [{ action: "move", files, x: 3, y: 4 }],
      [{ action: "drop", files, x: 5, y: 6 }]
    ]);
  });

  it("stops informing a listener after it unsubscribes", () => {
    const service = new DragAndDropService();
    const listener = vi.fn();
    const unsubscribe = service.subscribe(listener);

    const session = service.start(files, 0, 0);
    unsubscribe();
    session.move(1, 1);

    expect(listener).toHaveBeenCalledOnce();
  });

  it.each([
    ["the returned function", (_service: DragAndDropService, _listener: DragAndDropListener, unsubscribe: () => void) => { unsubscribe(); }],
    ["unsubscribe", (service: DragAndDropService, listener: DragAndDropListener) => { service.unsubscribe(listener); }]
  ])("only removes the given listener with %s", (_, remove) => {
    const service = new DragAndDropService();
    const [first, second] = [vi.fn(), vi.fn()];
    service.subscribe(first);
    const unsubscribe = service.subscribe(second);

    remove(service, second, unsubscribe);
    service.start(files, 0, 0);

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("still informs the other listeners when one unsubscribes during an event", () => {
    const service = new DragAndDropService();
    const second = vi.fn();

    const unsubscribe = service.subscribe(() => { unsubscribe(); });
    service.subscribe(second);
    service.start(files, 0, 0);

    expect(second).toHaveBeenCalledOnce();
  });
});
