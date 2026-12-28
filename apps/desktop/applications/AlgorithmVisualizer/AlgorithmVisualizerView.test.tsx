// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import AlgorithmVisualizerView from "./AlgorithmVisualizerView";

describe("AlgorithmVisualizerView", () => {
  beforeEach(async () => {
    vi.stubGlobal("ResizeObserver", class {
      public observe() {}
      public disconnect() {}
    });

    // jsdom doesn't support the canvas, so the graphs aren't rendered
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);

    openView(createDesktop(), '/Applications/Algorithms.app', AlgorithmVisualizerView);
    // The pages are loaded dynamically
    await screen.findByRole("heading", { name: "Sorting" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function getInput(label: string): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  // Just like a browser, this triggers a change for every character that is added to the current value
  function type(input: HTMLInputElement, value: string): void {
    fireEvent.change(input, { target: { value: '' } });

    for (const char of value) {
      fireEvent.change(input, { target: { value: input.value + char } });
    }
  }

  it.each([
    ['Bubble sort', 'Bubble sort'],
    ['Bogo sort', 'Bogo sort'],
    ['Merge sort', 'Merge sort'],
    ['Quick sort', 'Quick Sort'],
    ['Heap sort', 'Heap sort'],
    ['Depth-first search', 'Depth-first search'],
    ['Breadth-first search', 'Breadth-first search'],
    ['A* search', 'A* Search']
  ])("opens %s and returns to the overview", async (name, title) => {
    fireEvent.click(screen.getByRole("button", { name }));
    expect(await screen.findByRole("heading", { name: title })).toBeDefined();
    expect(screen.getByRole("button", { name: "Start" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Return to overview" }));
    expect(await screen.findByRole("heading", { name: "Sorting" })).toBeDefined();
  });

  it("passes the options to the algorithm", async () => {
    const [sortingStrategy] = screen.getAllByRole("combobox");
    fireEvent.change(sortingStrategy, { target: { value: 'sorted-right-to-left' } });
    type(getInput('Data generation points'), '120');

    fireEvent.click(screen.getByRole("button", { name: "Bubble sort" }));
    await screen.findByRole("button", { name: "Start" });

    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe('sorted-right-to-left');
    expect(getInput('Data generation points').value).toBe('120');
  });

  it("limits the size of the data", () => {
    type(getInput('Data generation points'), '9999');
    expect(getInput('Data generation points').value).toBe('2048');

    type(getInput('Path finding area width'), '999');
    expect(getInput('Path finding area width').value).toBe('100');
  });

  it("only enforces the minimum size after leaving the field", () => {
    const input = getInput('Path finding area width');

    type(input, '12');
    expect(input.value).toBe('12');
    fireEvent.blur(input);
    expect(input.value).toBe('12');

    type(input, '3');
    expect(input.value).toBe('3');
    fireEvent.blur(input);
    expect(input.value).toBe('5');
  });

  it("can leave a field empty to use the default size", async () => {
    const input = getInput('Path finding area width');
    type(input, '');
    fireEvent.blur(input);
    expect(input.value).toBe('');

    fireEvent.click(screen.getByRole("button", { name: "A* search" }));
    await screen.findByRole("button", { name: "Start" });
    expect(getInput('Path finding area width').value).toBe('40');
  });
});
