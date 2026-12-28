// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Window } from "@/components/WindowManagement/WindowCompositor";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import CalculatorView from "./CalculatorView";
import styles from "./CalculatorView.module.css";

describe("CalculatorView", () => {
  let desktop: TestDesktop;
  let calculator: Window;

  beforeEach(() => {
    desktop = createDesktop();
    calculator = openView(desktop, '/Applications/Calculator.app', CalculatorView);
  });

  function press(...keys: string[]): void {
    for (const key of keys) { fireEvent.keyDown(window, { key }); }
  }

  // Every character is a key press, spaces are only there to keep the tests readable
  function type(keys: string): void {
    press(...keys.replaceAll(' ', ''));
  }

  function click(name: string): void {
    fireEvent.click(screen.getByRole("button", { name }));
  }

  function current(): string | null | undefined {
    return document.querySelector(`.${styles['result-current']}`)?.textContent;
  }

  function history(): string | null | undefined {
    return document.querySelector(`.${styles['result-history']}`)?.textContent;
  }

  function calculate(keys: string): string | null | undefined {
    press('Escape');
    type(keys);
    press('Enter');

    return current();
  }

  it("can be used with the buttons", () => {
    expect(current()).toBe('0');

    for (const name of ['1', '2', '+', '3', '.', '5']) { click(name); }
    expect(current()).toBe('12 + 3.5');

    click('=');
    expect(current()).toBe('15.5');
    expect(history()).toBe('12 + 3.5');

    click('AC');
    expect(current()).toBe('0');
    expect(history()).toBe('');
  });

  it("only uses the keyboard when the window is focused", () => {
    type('1');
    desktop.manager.open('/Applications/Notes.app');
    type('2');
    expect(current()).toBe('1');

    desktop.compositor.focus(calculator.id);
    type('3');
    expect(current()).toBe('13');
  });

  it("ignores keyboard shortcuts", () => {
    fireEvent.keyDown(window, { key: '1', metaKey: true });
    fireEvent.keyDown(window, { key: '1', ctrlKey: true });

    expect(current()).toBe('0');
  });

  it.each([
    ['1 + 2', '3'],
    ['5 - 7', '-2'],
    ['6 * 7', '42'],
    ['9 / 2', '4.5'],
    ['1,5 + 1', '2.5'],
    ['.5 + 1', '1.5']
  ])("calculates %s", (equation, expected) => {
    expect(calculate(equation)).toBe(expected);
  });

  it.each([
    ['2 + 3 * 4', '14'],
    ['2 * 3 + 4', '10'],
    ['10 - 5 - 2', '3'],
    ['8 / 4 / 2', '1'],
    ['(2 + 3) * 4', '20'],
    ['2 * (3 + (4 - 1))', '12']
  ])("uses the correct order of operations for %s", (equation, expected) => {
    expect(calculate(equation)).toBe(expected);
  });

  it.each([
    ['50%', '0.5'],
    ['200 * 10%', '20'],
    ['200 / 10%', '2000'],
    ['200 + 10%', '220'],
    ['200 - 10%', '180']
  ])("calculates the percentage of %s", (equation, expected) => {
    expect(calculate(equation)).toBe(expected);
  });

  it("supports negative values", () => {
    expect(calculate('-5 + 2')).toBe('-3');
    expect(calculate('-(1 + 2) * 2')).toBe('-6');
  });

  it("completes an unfinished equation", () => {
    expect(calculate('5 +')).toBe('5');
    expect(calculate('2 * (3 + 4')).toBe('14');
    expect(history()).toBe('2 * ( 3 + 4 )');
  });

  it("adds a multiplication between a number and a parenthesis", () => {
    expect(calculate('2(3 + 4)')).toBe('14');
  });

  describe("entering an equation", () => {
    it.each([
      ["removes leading zeros", '007', '7'],
      ["allows a single decimal separator", '1.2.3', '1.23'],
      ["replaces the operator", '1 + *', '1 *'],
      ["ignores a closing parenthesis that isn't opened", '1)', '1'],
      ["ignores a second percent sign", '1%%', '1%']
    ])("%s", (_, keys, expected) => {
      type(keys);

      expect(current()).toBe(expected);
    });

    it("removes the last part with a backspace", () => {
      type('12 + 3');

      const states = ['12 +', '12', '1', '0', '0'];
      for (const state of states) {
        press('Backspace');
        expect(current()).toBe(state);
      }
    });

    it("inverts the last number or group", () => {
      type('1 + 2');
      click('inv');
      expect(current()).toBe('1 + -2');

      click('inv');
      expect(current()).toBe('1 + 2');

      press('Escape');
      type('(1 + 2)');
      click('inv');
      press('Enter');
      expect(current()).toBe('-3');
    });
  });

  describe("rounding", () => {
    it.each([
      ['0.1 + 0.2', '0.3'],
      ['1.1 * 3', '3.3'],
      ['1 / 3', '0.333333'],
      ['2 / 3', '0.666667'],
      ['0 - 2 / 3', '-0.666667'],
      ['1 / 8', '0.125'],
      ['0.1 + 0.2 - 0.3', '0'],
      ['0 - 1 / 9000000', '0'],
      ['1000000 * 1000000', '1000000000000']
    ])("shows the answer of %s with at most 6 decimals", (equation, expected) => {
      expect(calculate(equation)).toBe(expected);
    });

    it("continues with the exact answer", () => {
      calculate('1 / 3');
      type('* 3');
      expect(current()).toBe('0.333333 * 3');

      press('Enter');
      expect(current()).toBe('1');
      expect(history()).toBe('0.333333 * 3');
    });

    it("stays rounded when the answer is inverted", () => {
      calculate('1 / 3');
      click('inv');

      expect(current()).toBe('-0.333333');
    });

    it("edits the number as it is shown", () => {
      calculate('1 / 3');
      type('+');
      press('Backspace', 'Backspace');
      expect(current()).toBe('0.33333');

      type('5');
      expect(current()).toBe('0.333335');
    });

    it("doesn't round the numbers that are entered", () => {
      type('0.12345678');
      expect(current()).toBe('0.12345678');

      type('* 100');
      press('Enter');
      expect(current()).toBe('12.345678');
    });
  });

  describe("after an answer", () => {
    beforeEach(() => { calculate('2 + 3'); });

    it("continues with the answer when an operator is entered", () => {
      type('* 2');
      press('Enter');

      expect(current()).toBe('10');
    });

    it("starts a new equation when a number is entered", () => {
      type('7');

      expect(current()).toBe('7');
    });

    it("can't edit the answer", () => {
      press('Backspace');

      expect(current()).toBe('5');
    });
  });

  it("keeps showing a math error until it is cleared", () => {
    expect(calculate('-')).toBe('Math error');

    type('1 + 1');
    expect(current()).toBe('Math error');

    press('Escape');
    expect(current()).toBe('0');
  });

  it.each(['1 / 0', '0 / 0'])("shows a math error for %s", (equation) => {
    // An error within an event handler doesn't reach the test, and would be reported as an uncaught error
    const onError = vi.fn((evt: ErrorEvent) => { evt.preventDefault(); });
    window.addEventListener('error', onError);

    try {
      expect(calculate(equation)).toBe('Math error');
      expect(onError).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it("can subtract from a number below one", () => {
    expect(calculate('0.5 - 2')).toBe('-1.5');
  });

  it("can multiply a number below one with a group", () => {
    expect(calculate('0.5(2 + 2)')).toBe('2');
  });

  it.each([
    ['-5', '5'],
    ['-10%', '10%'],
    ['2 * (-5', '2 * ( 5']
  ])("inverts %s, which has been entered as a negative number", (keys, expected) => {
    type(keys);
    click('inv');

    expect(current()).toBe(expected);
  });

  it("keeps a number negative after correcting its sign", () => {
    expect(calculate('- + - 5')).toBe('-5');
  });

  it.each([
    ['+', '2 +', '7'],
    ['-', '2 * -', '-10']
  ])("handles %s after a negation within an equation", (operator, expected, answer) => {
    // Only leaves the negation of the second number
    type('2 * 5');
    click('inv');
    press('Backspace');
    expect(current()).toBe('2 * -');

    type(operator);
    expect(current()).toBe(expected);

    type('5');
    press('Enter');
    expect(current()).toBe(answer);
  });
});
