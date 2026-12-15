export class Stack<T> {
  private storage: T[] = [];

  public push(value: T): void {
    this.storage.push(value);
  }

  public pop(): T | null {
    if (this.size() === 0) { return null; }

    return this.storage.pop()!;
  }

  public peek(): T | null {
    return this.storage[this.storage.length - 1] ?? null;
  }

  public size(): number {
    return this.storage.length;
  }
}
