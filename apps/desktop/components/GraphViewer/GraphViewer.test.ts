import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Area, AreaTile, AreaView } from "@/applications/AlgorithmVisualizer/Algorithms/Containers/AreaView";
import { SortView, SortViewEntry } from "@/applications/AlgorithmVisualizer/Algorithms/Containers/SortingView";
import { AreaGraph, BarGraph } from "./GraphViewer";

type DrawnRectangle = [color: string, x: number, y: number, width: number, height: number];

// Only the parts of the canvas that are used, and keeps track of everything that has been drawn
class FakeCanvas extends EventTarget {
  public drawn: DrawnRectangle[] = [];

  private context = {
    fillStyle: '',
    fillRect: (x: number, y: number, width: number, height: number) => {
      this.drawn.push([this.context.fillStyle, x, y, width, height]);
    }
  };

  constructor(public width: number, public height: number, private supported: boolean = true) {
    super();
  }

  public getContext(kind: string) {
    return this.supported && kind === '2d' ? this.context : null;
  }

  public asElement(): HTMLCanvasElement {
    return this as unknown as HTMLCanvasElement;
  }
}

const background = '#000';

describe("BarGraph", () => {
  const entries: SortViewEntry[] = [
    { value: 1, color: 'white' },
    { value: 4, color: 'red' },
    { value: 2, color: 'green' }
  ];

  function createGraph(): BarGraph {
    return new BarGraph(new SortView(entries));
  }

  it("draws the bars from the bottom, relative to the highest value", () => {
    const canvas = new FakeCanvas(300, 200);

    expect(createGraph().bind(canvas.asElement())).toBe(true);

    // Every bar has a margin of 5% on both sides
    expect(canvas.drawn).toEqual([
      [background, 0, 0, 300, 200],
      ['#fff', 5, 150, 90, 50],
      ['#f00', 105, 0, 90, 200],
      ['#0f0', 205, 100, 90, 100]
    ]);
  });

  it("draws the bars again when the canvas is resized", () => {
    const canvas = new FakeCanvas(300, 200);
    const graph = createGraph();
    graph.bind(canvas.asElement());
    canvas.drawn = [];

    graph.resize(600, 400);

    expect([canvas.width, canvas.height]).toEqual([600, 400]);
    expect(canvas.drawn).toEqual([
      [background, 0, 0, 600, 400],
      ['#fff', 10, 300, 180, 100],
      ['#f00', 210, 0, 180, 400],
      ['#0f0', 410, 200, 180, 200]
    ]);
  });

  it("doesn't draw anything without a canvas", () => {
    const graph = createGraph();

    expect(() => {
      graph.resize(600, 400);
      graph.render();
    }).not.toThrow();
  });

  it("doesn't draw anything when the canvas isn't supported", () => {
    const canvas = new FakeCanvas(300, 200, false);
    const graph = createGraph();

    expect(graph.bind(canvas.asElement())).toBe(false);
    expect(() => graph.resize(600, 400)).not.toThrow();
    expect(canvas.drawn).toEqual([]);
  });
});

describe("AreaGraph", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function createView(grid: AreaTile[][]): AreaView {
    const view = new AreaView();
    view.setData(new Area(grid, { x: 0, y: 0 }, { x: 0, y: 0 }));

    return view;
  }

  it("draws every tile on top of its border", () => {
    const canvas = new FakeCanvas(20, 20);
    const graph = new AreaGraph(createView([['start', 'open'], ['wall', 'end']]));

    expect(graph.bind(canvas.asElement())).toBe(true);

    expect(canvas.drawn).toEqual([
      [background, 0, 0, 20, 20],
      ['#000', 0, 0, 10, 10], ['#0f0', 1, 1, 10, 10],
      ['#000', 10, 0, 10, 10], ['#fff', 11, 1, 10, 10],
      ['#000', 0, 10, 10, 10], ['#000', 1, 11, 10, 10],
      ['#000', 10, 10, 10, 10], ['#f00', 11, 11, 10, 10]
    ]);
  });

  it("aligns the tiles to whole pixels", () => {
    const canvas = new FakeCanvas(25, 10);
    new AreaGraph(createView([['open', 'open']])).bind(canvas.asElement());

    expect(canvas.drawn.slice(1)).toEqual([
      ['#000', 0, 0, 13, 13], ['#fff', 1, 1, 13, 13],
      ['#000', 12, 0, 13, 13], ['#fff', 13, 1, 13, 13]
    ]);
  });

  it("shows which tiles are visited, and the path that has been found", () => {
    const canvas = new FakeCanvas(30, 10);
    const view = createView([['open', 'open', 'open']]);
    void view.visit(0, 0);
    void view.visit(1, 0);
    view.setHappyPath([{ x: 1, y: 0 }]);

    new AreaGraph(view).bind(canvas.asElement());

    // Skips the background, and the borders of the tiles
    const colors = canvas.drawn.slice(1).filter((_, index) => index % 2 === 1).map(([color]) => color);
    expect(colors).toEqual(['#5ca314', '#90e83c', '#fff']);
  });

  it("doesn't draw anything when the canvas isn't supported", () => {
    const canvas = new FakeCanvas(20, 20, false);
    const graph = new AreaGraph(createView([['open']]));

    expect(graph.bind(canvas.asElement())).toBe(false);
    expect(() => graph.render()).not.toThrow();
    expect(canvas.drawn).toEqual([]);
  });

  it("informs the listeners about a pressed pointer, until they disconnect", () => {
    const canvas = new FakeCanvas(20, 20);
    const graph = new AreaGraph(createView([['open']]));
    graph.bind(canvas.asElement());

    const [first, second] = [vi.fn(), vi.fn()];
    graph.subscribe(first);
    graph.subscribe(second);

    const event = new Event('pointerdown');
    canvas.dispatchEvent(event);
    expect(first).toHaveBeenCalledExactlyOnceWith(event);

    graph.disconnect(first);
    canvas.dispatchEvent(new Event('pointerdown'));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("can't be listened to without a canvas", () => {
    const graph = new AreaGraph(createView([['open']]));
    const listener = vi.fn();

    expect(() => {
      graph.subscribe(listener);
      graph.disconnect(listener);
    }).not.toThrow();
  });
});
