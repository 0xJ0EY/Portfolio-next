import { describe, expect, it, vi } from "vitest";
import { ObserverSubject } from "./Observer";

class TestSubject extends ObserverSubject<number> {
  public emit(value: number) { this.notify(value); }
}

describe("ObserverSubject", () => {
  it("notifies every observer", () => {
    const subject = new TestSubject();
    const first = vi.fn();
    const second = vi.fn();

    subject.subscribe(first);
    subject.subscribe(second);
    subject.emit(42);

    expect(first).toHaveBeenCalledExactlyOnceWith(42);
    expect(second).toHaveBeenCalledExactlyOnceWith(42);
  });

  it("only unsubscribes the given observer", () => {
    const subject = new TestSubject();
    const first = vi.fn();
    const second = vi.fn();

    const unsubscribe = subject.subscribe(first);
    subject.subscribe(second);

    unsubscribe();
    unsubscribe(); // Unsubscribing twice shouldn't remove another observer
    subject.emit(42);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  // FIXME: Known bug, notify() iterates over the list that is being modified. Replace it.fails with it once fixed.
  it.fails("still notifies the other observers when one unsubscribes during a notification", () => {
    const subject = new TestSubject();
    const second = vi.fn();

    const unsubscribe = subject.subscribe(() => { unsubscribe(); });
    subject.subscribe(second);
    subject.emit(42);

    expect(second).toHaveBeenCalledOnce();
  });
});
