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

function draw(area: Area): string[] {
  const symbols: Record<AreaTile, string> = { wall: '#', open: ' ', start: 'S', end: 'E' };

  return area.getGrid().map(row => row.map(tile => symbols[tile]).join(''));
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

  it.each([[4, 0], [0, 3]])("doesn't have a tile after the last row and column, at %d, %d", (x, y) => {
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

  it("surrounds an open field with walls", () => {
    vi.spyOn(Math, "random").mockReturnValueOnce(0).mockReturnValueOnce(0.99);

    expect(draw(generateOpenFieldArea(6, 5))).toEqual([
      '######',
      'S    #',
      '#    #',
      '#    E',
      '######'
    ]);
  });

  it.each([
    ["on every other column of an uneven width", 7, '# # # #'],
    ["on every other column of an uneven width", 9, '# # # # #'],
    ["from both sides of an even width", 10, '# #  # # #'],
    ["from both sides of an even width", 12, '# # #  # # #']
  ])("places the pipes %s of %d", (_, width, pipes) => {
    // The opening of every pipe is halfway the height
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    const wall = '#'.repeat(width);
    const middle = `S${' '.repeat(width - 2)}E`;

    expect(draw(generatePipes(width, 5))).toEqual([wall, pipes, middle, pipes, wall]);
  });

  it("carves a maze in a random direction, until there is no room left", () => {
    const random = vi.spyOn(Math, "random");
    random.mockReturnValueOnce(0.3); // The height of the start

    // The order of the directions for every tile, which results in left, down, right and up
    let calls = 0;
    random.mockImplementation(() => [0.5, 0.9, 0.7, 0.1][calls++ % 4]);

    expect(draw(generateMaze(7, 7))).toEqual([
      '#######',
      '##    #',
      'S # ###',
      '# #   #',
      '# ### E',
      '#     #',
      '#######'
    ]);
  });

  it.each([[7, 7], [21, 11], [40, 20]])("generates a maze of %d by %d with a single path between every tile", (width, height) => {
    const rng = new PRNG(`maze-${width}x${height}`);
    vi.spyOn(Math, "random").mockImplementation(() => unwrap(rng.random()) ?? 0);

    const rows = draw(generateMaze(width, height));
    const isOpen = (x: number, y: number) => rows[y][x] === ' ';

    let tiles = 0;
    let connections = 0;

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        if (!isOpen(x, y)) { continue; }

        tiles++;
        if (isOpen(x + 1, y)) { connections++; }
        if (isOpen(x, y + 1)) { connections++; }
      }
    }

    // Every additional connection would result in a loop
    expect(connections).toBe(tiles - 1);
  });

  it("always places the end of a maze next to an open tile", () => {
    // The tile at this height isn't part of the maze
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

  it("is empty without any data", () => {
    const view = new AreaView();

    expect([view.getWidth(), view.getHeight()]).toEqual([0, 0]);
    expect(view.getTile(0, 0)).toBeNull();
  });

  it("has the size of the area", () => {
    expect([view.getWidth(), view.getHeight()]).toEqual([4, 3]);
  });

  it("hasn't visited the tiles outside of the area", () => {
    expect(view.hasVisited(-1, 1)).toBe(false);
    expect(view.hasVisited(1, 3)).toBe(false);
  });

  it("only shows the exact points of the happy path", () => {
    view.setData(generateOpenFieldArea(5, 5));
    view.setHappyPath([{ x: 2, y: 2 }]);

    expect(view.getTile(2, 2)).toBe('happy-path');
    expect(view.getTile(2, 1)).toBe('open');
    expect(view.getTile(1, 2)).toBe('open');
  });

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

    view.clearVisited();
    expect(view.rerender()).toBe(true);
  });
});
