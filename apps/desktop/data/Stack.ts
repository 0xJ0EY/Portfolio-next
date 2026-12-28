export class Stack<T> {
  private storage: T[] = [];

  public push(value: T): void {
    this.storage.push(value);
  }

  public pop(): T | null {
    return this.storage.pop() ?? null;
  }

  public peek(): T | null {
    return this.storage[this.storage.length - 1] ?? null;
  }

  public size(): number {
    return this.storage.length;
  }
}
