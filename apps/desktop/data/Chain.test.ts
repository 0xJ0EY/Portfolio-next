import { describe, expect, it } from "vitest";
import { Chain } from "./Chain";

function createChain<T>(...values: T[]) {
  const chain = new Chain<T>();
  const nodes = values.map((value) => chain.append(value));

  return { chain, nodes };
}

// Checks the links in both directions, as a broken prev link isn't visible in toArray()
function expectChain<T>(chain: Chain<T>, values: T[]) {
  expect(chain.toArray()).toEqual(values);
  expect([...chain.iterFromTail()].map((node) => node.value)).toEqual(values);
  expect([...chain.iterFromHead()].map((node) => node.value)).toEqual([...values].reverse());

  expect(chain.count()).toBe(values.length);
  expect(chain.getTail()?.value).toBe(values[0]);
  expect(chain.getHead()?.value).toBe(values[values.length - 1]);
}

describe("Chain", () => {
  it("starts empty", () => {
    expectChain(new Chain(), []);
  });

  it("appends to the head and prepends to the tail", () => {
    const { chain } = createChain(2, 3);
    chain.prepend(1);

    expectChain(chain, [1, 2, 3]);
  });

  it("can prepend to an empty chain", () => {
    const chain = new Chain<number>();
    chain.prepend(2);
    expectChain(chain, [2]);

    chain.prepend(1);
    expectChain(chain, [1, 2]);
  });

  it("inserts an element after the given node", () => {
    const { chain, nodes } = createChain(1, 3);
    chain.insert(nodes[0], 2);

    expectChain(chain, [1, 2, 3]);
  });

  it("updates the head when inserting after the last node", () => {
    const { chain, nodes } = createChain(1, 2);
    chain.insert(nodes[1], 3);

    expectChain(chain, [1, 2, 3]);
  });

  it.each([
    ["first", 0, [2, 3]],
    ["middle", 1, [1, 3]],
    ["last", 2, [1, 2]]
  ])("unlinks the %s node", (_, index, expected) => {
    const { chain, nodes } = createChain(1, 2, 3);
    chain.unlink(nodes[index]);

    expectChain(chain, expected);
    expect(nodes[index]).toMatchObject({ next: null, prev: null });
  });

  it("is empty after unlinking the only node", () => {
    const { chain, nodes } = createChain(1);
    chain.unlink(nodes[0]);

    expectChain(chain, []);
  });

  it("moves nodes to the head and the tail", () => {
    const { chain, nodes } = createChain(1, 2, 3);

    chain.moveToHead(nodes[0]);
    expectChain(chain, [2, 3, 1]);

    chain.moveToTail(nodes[2]);
    expectChain(chain, [3, 2, 1]);
  });

  it("cuts off every node after the given node", () => {
    const { chain, nodes } = createChain(1, 2, 3, 4);
    chain.cutOff(nodes[1]);

    expectChain(chain, [1, 2]);
  });
});

describe("ChainIterator", () => {
  it("can be iterated more than once", () => {
    const iterator = createChain(1, 2).chain.iterFromTail();

    expect([...iterator]).toHaveLength(2);
    expect([...iterator]).toHaveLength(2);
  });

  it("finds the first match in the direction of the iterator", () => {
    const { chain } = createChain(1, 2, 3, 4);
    const isEven = (value: number) => value % 2 === 0;

    expect(chain.iterFromTail().find(isEven)).toBe(2);
    expect(chain.iterFromHead().find(isEven)).toBe(4);
    expect(chain.iterFromTail().find((value) => value > 4)).toBeNull();
  });
});
