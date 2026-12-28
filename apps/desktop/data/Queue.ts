export class Queue<T> {
  private storage: T[] = [];

  public enqueue(value: T): void {
    this.storage.push(value);
  }

  public dequeue(): T | null {
    return this.storage.shift() ?? null;
  }

  public peek(): T | null {
    return this.storage[0] ?? null;
  }

  public size(): number {
    return this.storage.length;
  }

  public toArray(): T[] {
    // Underlying data structure is already an array, so just return that
    return this.storage;
  }
}
