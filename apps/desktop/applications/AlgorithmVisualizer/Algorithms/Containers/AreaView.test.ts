import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { Point } from "@/applications/math";
import { PRNG } from "@/data/PRNG";
import { adjacentEdges, pointToString } from "../../Util";
import { Area, AreaTile, AreaView, generateMaze, generateOpenFieldArea, generatePipes } from "./AreaView";

function createArea(): Area {
  const grid: AreaTile[][] = [
    ['wall', 'wall', 'wall', 'wall'],
    ['start', 'open', 'open', 'end'],
    ['wall', 'wall', 'wall', 'wall']
  ];

  return new Area(grid, { x: 0, y: 1 }, { x: 3, y: 1 });
}

function canReachEnd(area: Area): boolean {
  const visited = new Set<string>();
  const points: Point[] = [area.getStart()];

  for (const point of points) {
    const tag = pointToString(point);
    const tile = area.getGrid()[point.y]?.[point.x] ?? 'wall';

    if (visited.has(tag) || tile === 'wall') { continue; }
    if (tile === 'end') { return true; }

    visited.add(tag);
    points.push(...adjacentEdges(point));
  }

  return false;
}

describe("Area", () => {
  it("knows its size, start and end", () => {
    const area = createArea();

    expect([area.getWidth(), area.getHeight(), area.getSize()]).toEqual([4, 3, 12]);
    expect(area.getTile(area.getStart().x, area.getStart().y)).toBe('start');
    expect(area.getTile(area.getEnd().x, area.getEnd().y)).toBe('end');
  });

  it("can change a tile", () => {
    const area = createArea();
    area.setTile(1, 1, 'wall');

    expect(area.getTile(1, 1)).toBe('wall');
  });

  it("doesn't have tiles before the first row and column", () => {
    const area = createArea();

    expect(area.getTile(-1, 0)).toBeNull();
    expect(area.getTile(0, -1)).toBeNull();
  });

  // FIXME: Known bug, inScope() also accepts the row and column directly after the last one. Replace it.fails with it once fixed.
  it.fails.each([[4, 0], [0, 3]])("doesn't have a tile after the last row and column, at %d, %d", (x, y) => {
    const area = createArea();

    expect(area.inScope(x, y)).toBe(false);
    expect(area.getTile(x, y)).toBeNull();
  });
});

describe("area generation", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe.each([
    ["generateMaze", generateMaze],
    ["generateOpenFieldArea", generateOpenFieldArea],
    ["generatePipes", generatePipes]
  ])("%s", (_, generate) => {
    // The sizes are the minimum, the default and an uneven size
    it.each([[5, 5], [40, 20], [21, 11]])("generates a solvable area of %d by %d", (width, height) => {
      const rng = new PRNG(`${width}x${height}`);
      vi.spyOn(Math, "random").mockImplementation(() => unwrap(rng.random()) ?? 0);

      for (let i = 0; i < 10; i++) {
        const area = generate(width, height);

        expect([area.getWidth(), area.getHeight()]).toEqual([width, height]);
        expect(area.getStart().x).toBe(0);
        expect(area.getEnd().x).toBe(width - 1);
        expect(canReachEnd(area)).toBe(true);
      }
    });
  });

  // FIXME: Known bug, findValidEndHeight() gives up after 10 attempts, after which the end is placed outside of the grid. Replace it.fails with it once fixed.
  it.fails("generates a maze when it is hard to find a place for the end", () => {
    // Always picks the same height, which isn't connected to the maze
    vi.spyOn(Math, "random").mockReturnValue(0.9);

    expect(canReachEnd(generateMaze(40, 20))).toBe(true);
  });
});

describe("AreaView", () => {
  let view: AreaView;

  beforeEach(() => {
    vi.useFakeTimers();

    view = new AreaView();
    view.setData(createArea());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function visit(x: number, y: number): Promise<void> {
    const visiting = view.visit(x, y);
    await vi.runAllTimersAsync();
    await visiting;
  }

  it("shows the visited tiles and the happy path", async () => {
    await visit(1, 1);
    await visit(2, 1);
    view.setHappyPath([{ x: 2, y: 1 }]);

    expect(view.getTile(1, 1)).toBe('visited');
    expect(view.getTile(2, 1)).toBe('happy-path');
    expect(view.accessedList).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }]);
  });

  it("keeps showing the start and end", async () => {
    await visit(0, 1);
    view.setHappyPath([{ x: 0, y: 1 }, { x: 3, y: 1 }]);

    expect(view.getTile(0, 1)).toBe('start');
    expect(view.getTile(3, 1)).toBe('end');
  });

  it("can clear the visited tiles", async () => {
    await visit(1, 1);
    view.setHappyPath([{ x: 2, y: 1 }]);
    view.clearVisited();

    expect(view.hasVisited(1, 1)).toBe(false);
    expect(view.getTile(1, 1)).toBe('open');
    expect(view.getTile(2, 1)).toBe('open');
  });

  it("only has to be rendered again after a change", async () => {
    expect(view.rerender()).toBe(false);

    await visit(1, 1);

    expect(view.rerender()).toBe(true);
    expect(view.rerender()).toBe(false);
  });
});
