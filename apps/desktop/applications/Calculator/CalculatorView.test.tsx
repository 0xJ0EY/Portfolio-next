// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  // An error within an event handler doesn't reach the test, and would be reported as an uncaught error
  function expectNoErrors(action: () => void): void {
    const onError = vi.fn((evt: ErrorEvent) => { evt.preventDefault(); });
    window.addEventListener('error', onError);

    try {
      action();
      expect(onError).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('error', onError);
    }
  }

  it("can be used with the buttons", () => {
    expect(current()).toBe('0');
    expect(history()).toBe('');

    for (const name of ['1', '2', '+', '3', '.', '5']) { click(name); }
    expect(current()).toBe('12 + 3.5');

    click('=');
    expect(current()).toBe('15.5');
    expect(history()).toBe('12 + 3.5');

    click('AC');
    expect(current()).toBe('0');
    expect(history()).toBe('');
  });

  it.each(['1', '2', '3', '4', '5', '6', '7', '8', '9'])("enters a %s with its button", (digit) => {
    click(digit);
    expect(current()).toBe(digit);

    click('0');
    expect(current()).toBe(`${digit}0`);
  });

  it.each([
    ['+', '8 + 2', '10'],
    ['-', '8 - 2', '6'],
    ['×', '8 * 2', '16'],
    ['÷', '8 / 2', '4']
  ])("calculates with the %s button", (operator, equation, answer) => {
    for (const name of ['8', operator, '2']) { click(name); }
    expect(current()).toBe(equation);

    click('=');
    expect(current()).toBe(answer);
  });

  it("can enter a percentage and correct it with the buttons", () => {
    for (const name of ['5', '%']) { click(name); }
    expect(current()).toBe('5%');

    click('←');
    expect(current()).toBe('5');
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

  it("ignores the keyboard after its window has been closed", () => {
    type('1');
    desktop.compositor.close(calculator.id);

    expectNoErrors(() => type('2'));
    expect(current()).toBe('1');
  });

  it("stops listening to the keyboard when it is removed", () => {
    cleanup();

    // The event would have been cancelled if it was still handled by the calculator
    expect(fireEvent.keyDown(window, { key: '1' })).toBe(true);
  });

  it("only prevents the default action of the keys it uses", () => {
    // E.g. "/" opens the quick find in Firefox
    expect(fireEvent.keyDown(window, { key: '/' })).toBe(false);
    expect(fireEvent.keyDown(window, { key: 'Tab' })).toBe(true);
  });

  it("ignores keys without a function", () => {
    type('1 + 2');
    press('Shift', 'a', 'ArrowLeft');

    expect(current()).toBe('1 + 2');
    expect(history()).toBe('');
  });

  it("calculates the answer with the = key", () => {
    type('1 + 2 =');

    expect(current()).toBe('3');
  });

  describe("when another element has the focus", () => {
    let element: HTMLElement;

    afterEach(() => { element.remove(); });

    function pressWithin(tagName: string, properties: Partial<HTMLElement> = {}): void {
      element = document.body.appendChild(document.createElement(tagName));
      // jsdom doesn't implement isContentEditable
      for (const [name, value] of Object.entries(properties)) { Object.defineProperty(element, name, { value }); }

      fireEvent.keyDown(element, { key: '1' });
    }

    it.each([
      ['input', {}],
      ['textarea', {}],
      ['div', { isContentEditable: true }]
    ])("doesn't use the keys that are typed into an editable %s", (tagName, properties) => {
      pressWithin(tagName, properties);

      expect(current()).toBe('0');
    });

    it("uses the keys that are pressed while a button has the focus", () => {
      pressWithin('button');

      expect(current()).toBe('1');
    });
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
    expect(calculate('-.5 + 2')).toBe('1.5');
  });

  it("completes an unfinished equation", () => {
    expect(calculate('5 +')).toBe('5');
    expect(calculate('2 * (3 + 4')).toBe('14');
    expect(history()).toBe('2 * ( 3 + 4 )');
  });

  it.each([
    ['5 +', '5', '5'],
    ['2 * (', '2', '2'],
    ['2 * (-', '2', '2'],
    ['2 * (3 + 4) -', '2 * ( 3 + 4 )', '14']
  ])("removes the unfinished part of %s", (equation, expected, answer) => {
    expect(calculate(equation)).toBe(answer);
    expect(history()).toBe(expected);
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
      ["ignores a second percent sign", '1%%', '1%'],
      ["ignores a closing parenthesis when all of them are closed", '(1 + 2))', '( 1 + 2 )'],
      ["ignores a percent sign without a number", '5 + %', '5 +'],
      ["ignores a number after a percent sign", '10%5', '10%'],
      ["ignores a number after a closing parenthesis", '(1 + 2)5', '( 1 + 2 )'],
      ["ignores an operator after an opening parenthesis", '(+', '('],
      ["adds a multiplication between a percentage and a parenthesis", '10%(', '10% * ('],
      ["closes a parenthesis after a percentage", '(10%)', '( 10% )'],
      ["adds a leading zero to a decimal after an operator", '5 + .5', '5 + 0.5'],
      ["shows a negative number without a space", '-5', '-5'],
      ["shows a negative number without a space within a group", '2 * (-5', '2 * ( -5'],
      ["removes the negation when it is entered twice", '--', '0'],
      ["subtracts from a negative number", '-5 -', '-5 -'],
      ["subtracts from zero", '0 + -', '0 -'],
      ["removes the negation within a group", '2 * (- +', '2 * (']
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

    it.each([
      ['Backspace', '10%', '10'],
      ['Backspace', '2 * (', '2 *'],
      ['Delete', '12', '1']
    ])("removes the last character with %s from %s", (key, keys, expected) => {
      type(keys);
      press(key);

      expect(current()).toBe(expected);
    });

    it("removes the digits of an inverted number before its sign", () => {
      type('12');
      click('inv');

      for (const state of ['-1', '-', '0']) {
        press('Backspace');
        expect(current()).toBe(state);
      }
    });

    it.each([
      ['0', '0'],
      ['0.0', '0.0'],
      ['5 +', '5 +'],
      ['2 * (', '2 * (']
    ])("has nothing to invert for %s", (keys, expected) => {
      type(keys);

      expectNoErrors(() => click('inv'));
      expect(current()).toBe(expected);
    });

    it("only inverts the last group", () => {
      type('2 * (1 + 2)');
      click('inv');
      expect(current()).toBe('2 * -( 1 + 2 )');

      click('inv');
      expect(current()).toBe('2 * ( 1 + 2 )');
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

    it.each([
      ['1000000000000 * 1000000000000', '1000000000000000000000000'],
      ['1500000000000 * 1000000000000', '1500000000000000000000000']
    ])("shows every digit of the large answer of %s", (equation, expected) => {
      expect(calculate(equation)).toBe(expected);
    });

    it("continues with an answer that is too small to be shown", () => {
      expect(calculate('1 / 10000000')).toBe('0');

      type('* 25000000');
      press('Enter');
      expect(current()).toBe('2.5');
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

    it("starts a new equation when a decimal separator is entered", () => {
      type('.');

      expect(current()).toBe('0.');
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

    type('(');
    expect(current()).toBe('Math error');

    press('Escape');
    expect(current()).toBe('0');
  });

  it.each(['1 / 0', '0 / 0'])("shows a math error for %s", (equation) => {
    expectNoErrors(() => calculate(equation));

    expect(current()).toBe('Math error');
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
    ['+', '1 + 2 +', '8'],
    ['-', '1 + 2 * -', '-9']
  ])("handles %s after a negation within an equation", (operator, expected, answer) => {
    // Only leaves the negation of the last number
    type('1 + 2 * 5');
    click('inv');
    press('Backspace');
    expect(current()).toBe('1 + 2 * -');

    type(operator);
    expect(current()).toBe(expected);

    type('5');
    press('Enter');
    expect(current()).toBe(answer);
  });
});
