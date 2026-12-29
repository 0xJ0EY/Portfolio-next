import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Point, pointMagnitude } from "@/applications/math";
import { SubViewParams } from "../../AlgorithmVisualizerView";
import { Area, AreaTile, AreaView } from "../Containers/AreaView";
import { PathFindingAlgorithmContainerProps, PathFindingAlgorithmEntrypoint } from "../Containers/Containers";
import Astar from "./Astar";
import Bfs from "./Bfs";
import Dfs from "./Dfs";

// The algorithms are only passed to the container, so return its props instead of rendering it
vi.mock("../Containers/PathFindingAlgorithmContainer", () => {
  const PathFindingAlgorithmContainer = (props: PathFindingAlgorithmContainerProps) => props;

  return { PathFindingAlgorithmContainer };
});

function getAlgorithm(component: (params: SubViewParams) => unknown): PathFindingAlgorithmEntrypoint {
  const params = { algorithmOptions: {} } as SubViewParams;

  return (component(params) as PathFindingAlgorithmContainerProps).entrypoint;
}

function createView(rows: string[]): AreaView {
  const tiles: Record<string, AreaTile> = { '#': 'wall', ' ': 'open', 'S': 'start', 'E': 'end' };

  function find(symbol: string): Point {
    const y = rows.findIndex(row => row.includes(symbol));
    return { x: rows[y].indexOf(symbol), y };
  }

  const view = new AreaView();
  view.setData(new Area(rows.map(row => [...row].map(symbol => tiles[symbol])), find('S'), find('E')));

  return view;
}

describe("path finding algorithms", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  // Returns the last path that was shown, from the start to the last visited point
  async function findPath(algorithm: PathFindingAlgorithmEntrypoint, view: AreaView): Promise<Point[]> {
    const setHappyPath = vi.spyOn(view, "setHappyPath");

    const finding = algorithm(view, new AbortController().signal);
    await vi.runAllTimersAsync();
    await finding;

    return setHappyPath.mock.lastCall?.[0].toReversed() ?? [];
  }

  const algorithms: [string, PathFindingAlgorithmEntrypoint][] = [
    ["breadth-first search", getAlgorithm(Bfs)],
    ["depth-first search", getAlgorithm(Dfs)],
    ["A* search", getAlgorithm(Astar)]
  ];

  describe.each(algorithms)("%s", (_, algorithm) => {
    it("finds a path from the start to the end", async () => {
      const view = createView([
        '#########',
        'S   #   #',
        '# # # # #',
        '# #   # E',
        '#########'
      ]);

      const path = await findPath(algorithm, view);
      const area = view.getArea();

      expect(path.at(0)).toEqual(area.getStart());
      expect(path.at(-1)).toEqual(area.getEnd());

      // Every step should be to an adjacent tile, without going through a wall
      for (const [index, point] of path.entries()) {
        expect(area.getTile(point.x, point.y)).not.toBe('wall');
        if (index > 0) { expect(pointMagnitude(path[index - 1], point)).toBe(1); }
      }
    });

    it("stops when the end can't be reached", async () => {
      const view = createView([
        '#######',
        'S  #  E',
        '#  #  #',
        '#######'
      ]);

      await findPath(algorithm, view);

      expect(view.hasVisited(2, 2)).toBe(true);
      expect(view.hasVisited(4, 1)).toBe(false);
      expect(view.hasVisited(6, 1)).toBe(false);
    });

    it("stays within an area that isn't surrounded by walls", async () => {
      const view = createView([
        'S #E',
        '  # '
      ]);
      const visit = vi.spyOn(view, "visit");

      await findPath(algorithm, view);

      const visited = visit.mock.calls.map(([x, y]) => `${x},${y}`);
      expect(new Set(visited)).toEqual(new Set(['0,0', '1,0', '0,1', '1,1']));
    });

    it("stops as soon as the end is reached", async () => {
      const view = createView([
        '     ',
        '  E  ',
        '     ',
        'S    '
      ]);
      const visit = vi.spyOn(view, "visit");

      await findPath(algorithm, view);

      const ends = visit.mock.calls.filter(([x, y]) => x === 2 && y === 1);
      expect(ends).toHaveLength(1);
      expect(visit.mock.lastCall).toEqual([2, 1]);
    });

    it("visits every tile only once", async () => {
      const view = createView([
        'S    #E',
        '     # ',
        '     # ',
      ]);
      const visit = vi.spyOn(view, "visit");

      await findPath(algorithm, view);

      const visited = visit.mock.calls.map(([x, y]) => `${x},${y}`);
      expect(visited).toHaveLength(15);
      expect(new Set(visited).size).toBe(15);
    });

    it("stops when it is aborted", async () => {
      const view = createView([
        '#######',
        'S     E',
        '#######'
      ]);

      const abortController = new AbortController();
      const finding = algorithm(view, abortController.signal);
      await vi.advanceTimersByTimeAsync(50);
      abortController.abort();
      await vi.runAllTimersAsync();
      await finding;

      expect(view.hasVisited(1, 1)).toBe(true);
      expect(view.hasVisited(6, 1)).toBe(false);
    });
  });

  it("breadth-first search finds the shortest path", async () => {
    const view = createView([
      '#######',
      'S     E',
      '#     #',
      '#     #',
      '#######'
    ]);

    expect(await findPath(getAlgorithm(Bfs), view)).toHaveLength(7);
  });

  // The end is in every direction, to make sure that the distance isn't only correct for one of them
  it.each([
    ["bottom right", ['S      ', '       ', '       ', '      E']],
    ["top left", ['E      ', '       ', '       ', '      S']],
    ["top right", ['      E', '       ', '       ', 'S      ']]
  ])("A* search goes straight to an end at the %s", async (_, rows) => {
    const view = createView(rows);
    const visit = vi.spyOn(view, "visit");

    const path = await findPath(getAlgorithm(Astar), view);

    // The end is six columns and three rows away, so there are no visits besides the shortest path
    expect(path).toHaveLength(10);
    expect(visit).toHaveBeenCalledTimes(10);
  });
});
