import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import { useEffect, useRef, useState } from "react";
import { Queue } from "@/data/Queue";
import styles from './CalculatorView.module.css';
import { Stack } from "@/data/Stack";

type NumberToken = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '-';
type Number = NumberToken[];

type Operator = '/' | '*' | '+' | '-';
type GroupingSymbol = '(' | ')';
type UnaryOperator = 'neg';
type PostfixOperator = 'percent';

type EquationPart =
  // The value of an answer is exact, it is only rounded when it is shown
  | { type: 'number', value: Number, isAnswer?: boolean }
  | { type: 'operator', value: Operator }
  | { type: 'unary', value: UnaryOperator }
  | { type: 'postfix', value: PostfixOperator }
  | { type: 'grouping', value: GroupingSymbol }
  | { type: 'error', value: 'error' };
type Equation = (EquationPart)[];

const MaxAnswerDecimals = 6;

function precedencePower(op: Operator): number {
  // Levels taken from the C programming language, the parenthesis get 16 for now, but should be filtered out by the shunting yard algorithm
  switch (op) {
    case "/": return 13;
    case "*": return 13;
    case "+": return 12;
    case "-": return 12;
  }
}

function isNumber(token: EquationPart): boolean {
  return token.type === 'number';
}

function isOperator(token: EquationPart): boolean {
  return token.type === 'operator';
}

function isUnaryOperator(token: EquationPart): boolean {
  return token.type === 'unary';
}

function isPostfixOperator(token: EquationPart): boolean {
  return token.type === 'postfix';
}

function isError(token: EquationPart): boolean {
  return token.type === 'error';
}

function serializeEquation(eq: Equation): string {
  function serializeNumber(number: Number): string {
    return number.join('');
  }

  function serializeOperator(operator: Operator): string {
    return operator;
  }

  function serializeGroupingSymbol(symbol: GroupingSymbol): string {
    return symbol;
  }

  function serializeUnaryOperator(operator: UnaryOperator): string {
    switch (operator) {
      case "neg": return "-";
    }
  }

  function serializePostfixOperator(operator: PostfixOperator): string {
    switch (operator) {
      case "percent": return "%";
    }
  }

  function serializePart(part: EquationPart): string {
    switch (part.type) {
      case "number": return serializeNumber(part.isAnswer ? roundNumber(part.value) : part.value);
      case "operator": return serializeOperator(part.value);
      case "unary": return serializeUnaryOperator(part.value);
      case "postfix": return serializePostfixOperator(part.value);
      case "grouping": return serializeGroupingSymbol(part.value);
      case "error": return "Math error";
    }
  }

  // A unary operator sticks to whatever follows it, e.g. "-(", a postfix operator sticks
  // to whatever precedes it, e.g. "10%", everything else is space separated
  return eq.reduce((acc, part, i) => {
    const sticks = i === 0 || eq[i - 1].type === "unary" || part.type === "postfix";
    const separator = sticks ? "" : " ";

    return acc + separator + serializePart(part);
  }, "");
}

function isLeftParenthesis(eqp: EquationPart): boolean {
  return eqp.type === "grouping" && eqp.value === "(";
}

function isRightParenthesis(eqp: EquationPart): boolean {
  return eqp.type === "grouping" && eqp.value === ")";
}

function isBaseState(eq: Equation): boolean {
  return eq.length === 1 && eq[0].type === "number" && eq[0].value.join('') === "0";
}

function isNegatedBaseState(eq: Equation): boolean {
  return eq.length === 1 && eq[0].type === "unary";
}

function lastOperandStart(eq: Equation): number | null {
  const last = eq[eq.length - 1];

  if (!last) { return null; }
  if (last.type === "number") { return eq.length - 1; }
  // A postfix operator belongs to the operand it follows, e.g. "10%" or "(1 + 2)%"
  if (last.type === "postfix") { return lastOperandStart(eq.slice(0, -1)); }
  if (!isRightParenthesis(last)) { return null; }

  let depth = 0;

  for (let i = eq.length - 1; i >= 0; i--) {
    if (isRightParenthesis(eq[i])) { depth++; }
    if (isLeftParenthesis(eq[i])) { depth--; }
    if (depth === 0) { return i; }
  }

  // Mismatched parenthesis
  return null;
}

function numberToJsNumber(num: Number): number {
  return parseFloat(num.join(''));
}

// Vide coded mess of a function
function jsNumberToNumber(num: number): Number {
  if (!Number.isFinite(num)) {
    throw new RangeError(`Cannot represent ${num} as a Number`);
  }

  // Format the magnitude, then prepend the sign as a leading '-' token
  const sign = num < 0 ? '-' : '';

  // toString() gives the shortest round-trippable form, but switches to
  // exponent notation for very large/small values (e.g. "1e+21", "1.5e-7")
  let str = Math.abs(num).toString();
  const [mantissa, exponentPart] = str.split('e');

  if (exponentPart !== undefined) {
    const exponent = parseInt(exponentPart, 10);
    const [intPart, fracPart = ''] = mantissa.split('.');
    const digits = intPart + fracPart;
    const pointIndex = intPart.length + exponent;

    if (pointIndex <= 0) {
      str = '0.' + '0'.repeat(-pointIndex) + digits;
    } else if (pointIndex >= digits.length) {
      str = digits + '0'.repeat(pointIndex - digits.length);
    } else {
      str = digits.slice(0, pointIndex) + '.' + digits.slice(pointIndex);
    }
  }

  return (sign + str).split('') as Number;
}

function roundNumber(num: Number): Number {
  return jsNumberToNumber(parseFloat(numberToJsNumber(num).toFixed(MaxAnswerDecimals)));
}

// Editing an answer continues with the digits that are visible, instead of the ones that are hidden by the rounding
function toEditable(part: EquationPart): EquationPart {
  if (part.type !== "number" || !part.isAnswer) { return part; }

  return { type: "number", value: roundNumber(part.value) };
}

// Unverified constructors, use with caution, never accept unverified user input with these
function num(x: string): EquationPart {
  return { type: 'number', value: x.split('') as Number };
}

function op(x: string): EquationPart {
  return { type: 'operator', value: x as Operator };
}

function unary(): EquationPart {
  return { type: 'unary', value: 'neg' };
}

function stripLingeringOperators(equation: Equation): Equation {
  // Copy, so we never mutate the array that lives in React state
  const eq = equation.slice();

  while (eq.length > 0) {
    const last = eq[eq.length - 1];
    const isDangling = last.type === "operator" || last.type === "unary" || isLeftParenthesis(last);

    if (!isDangling) { break; }

    eq.pop();
  }

  return eq;
}

function openParenthesisCount(eq: Equation): number {
  return eq.reduce((depth, part) => {
    if (isLeftParenthesis(part)) { return depth + 1; }
    if (isRightParenthesis(part)) { return depth - 1; }
    return depth;
  }, 0);
}

function closeOpenParentheses(eq: Equation): Equation {
  const missing = Math.max(0, openParenthesisCount(eq));
  const closing: EquationPart[] = Array.from({ length: missing }, () => ({ type: "grouping", value: ")" }));

  return eq.concat(closing);
}

function endsInOperand(eq: Equation): boolean {
  const last = eq[eq.length - 1];

  return !!last && (last.type === "number" || last.type === "postfix" || isRightParenthesis(last));
}

// Based on Dijkstra's shunting yard algo
function convertInfixToRPN(equation: Equation): Equation {
  const outputQueue: Queue<EquationPart> = new Queue();
  const operatorStack: Stack<EquationPart> = new Stack();

  function handleLeftParenthesis(x: EquationPart): void {
    operatorStack.push(x);
  }

  function handleRightParenthesis(): void {
    let part = operatorStack.pop();

    while (part !== null && !isLeftParenthesis(part)) {
      outputQueue.enqueue(part);
      part = operatorStack.pop();
    }

    // The stack ran out before finding the left parenthesis
    if (part === null) { console.error("mismatch of left paren"); }
  }

  function handleRegularOperator(x: EquationPart): void {
    let cont = true;

    while (cont) {
      const o1 = x.value as Operator;

      const stackValue = operatorStack.peek();
      if (stackValue === null) { break; }

      // A prefix unary operator binds tighter than any binary operator, so it always goes first
      if (stackValue.type === "unary") {
        operatorStack.pop();
        outputQueue.enqueue(stackValue);
        continue;
      }

      // there is an operator o2 at the top of the operator stack which is not a left parenthesis,
      // Parentis are not operators but grouping symbols
      if (stackValue.type !== "operator") { break; }
      const o2 = stackValue.value;

      // and (o2 has greater precedence than o1 or (o1 and o2 have the same precedence and o1 is left-associative))
      // TODO: same precedence is not impl for now
      const p = precedencePower(o2) >= precedencePower(o1);

      if (p) {
        // pop o2 from the operator stack into the output queue
        operatorStack.pop();
        outputQueue.enqueue(stackValue);
      }

      cont = p;
    }

    // push o1 onto the operator stack
    operatorStack.push(x);
  }

  for (const x of equation) {
    if (isNumber(x)) { outputQueue.enqueue(x); }

    // A postfix operator applies to the operand that is already complete in the output queue
    if (isPostfixOperator(x)) {
      outputQueue.enqueue(x);
      continue;
    }

    if (isLeftParenthesis(x)) {
      handleLeftParenthesis(x);
      continue;
    }

    if (isRightParenthesis(x)) {
      handleRightParenthesis();
      continue;
    }

    if (isUnaryOperator(x)) {
      operatorStack.push(x);
      continue;
    }

    if (isOperator(x)) { handleRegularOperator(x); }
  }

  let remaining = operatorStack.pop();

  while (remaining !== null) {
    outputQueue.enqueue(remaining);
    remaining = operatorStack.pop();
  }

  return outputQueue.toArray();
}

type StackValue = { value: number, percent: boolean };

function plain(value: number): StackValue {
  return { value, percent: false };
}

function resolve(x: StackValue): number {
  return x.percent ? x.value / 100 : x.value;
}

function applyOperator(operator: Operator, left: StackValue, right: StackValue): StackValue {
  const x = resolve(left);

  if (!right.percent) {
    const y = right.value;

    switch (operator) {
      case "/": return plain(x / y);
      case "*": return plain(x * y);
      case "+": return plain(x + y);
      case "-": return plain(x - y);
    }
  }

  const p = right.value;

  switch (operator) {
    case "/": return plain(x * 100 / p);
    case "*": return plain(x * p / 100);
    case "+": return plain(x + x * p / 100);
    case "-": return plain(x - x * p / 100);
  }
}

function computeRPN(input: Equation): Equation {
  const stack: Stack<StackValue> = new Stack();

  for (const i of input) {
    if (i.type === "number") { stack.push(plain(numberToJsNumber(i.value))); }

    if (isUnaryOperator(i)) {
      const x = stack.pop();
      if (!x) { continue; }

      // Negating keeps a percentage a percentage: -(10)% is still relative to its left operand
      stack.push({ value: -x.value, percent: x.percent });
    }

    if (isPostfixOperator(i)) {
      const x = stack.pop();
      if (!x) { continue; }

      // "10%%" is not something we allow entering, but resolve the inner one just in case
      stack.push({ value: resolve(x), percent: true });
    }

    if (i.type === "operator") {
      // These operators all require at least 2 numbers on the stack
      if (stack.size() < 2) { continue; }

      const [y, x] = [stack.pop(), stack.pop()];
      if (!x || !y) { continue; }

      stack.push(applyOperator(i.value, x, y));
    }
  }

  const result = stack.pop();

  if (!result) { return [{ type: 'error', value: 'error' }]; }

  const answer = resolve(result);

  // E.g. a division by zero
  if (!Number.isFinite(answer)) { return [{ type: 'error', value: 'error' }]; }

  return [{ type: "number", value: jsNumberToNumber(answer), isAnswer: true }];
}

/* eslint-disable @stylistic/list-style */
const numberKeys: Record<string, NumberToken> = {
  '0': '0', '1': '1', '2': '2', '3': '3', '4': '4',
  '5': '5', '6': '6', '7': '7', '8': '8', '9': '9',
  '.': '.', ',': '.'
};

const operatorKeys: Record<string, Operator> = {
  '+': '+', '-': '-', '*': '*', '/': '/'
};
/* eslint-enable @stylistic/list-style */

function isTypingInEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) { return false; }

  return target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA";
}

export default function CalculatorApplicationView(props: WindowProps) {
  const { application, windowContext } = props;

  const [current, setCurrent] = useState<Equation>([num("0")]);
  const [history, setHistory] = useState<Equation>([]);
  const [isAnswer, setIsAnswer] = useState<boolean>(false);

  function updateCurrent(eq: Equation): void {
    setIsAnswer(false);
    setCurrent(eq);
  }

  function enterNumber(char: NumberToken): void {
    // A math error stays until AC clears it
    if (isError(current[current.length - 1])) { return; }

    // A computed answer is replaced by the new number, rather than appended to
    const eq: Equation = isAnswer ? [num("0")] : current;

    let last: EquationPart = toEditable(eq[eq.length - 1]);
    let slice = eq.slice(0, eq.length - 1) ?? [];

    // "10%" is a finished operand, an operator has to come next
    if (isPostfixOperator(last) || isRightParenthesis(last)) { return; }

    function isZero(part: EquationPart): boolean {
      return (
        part.type === "number" &&
        part.value.length === 1 &&
        part.value[0] === "0"
      );
    }

    function isUnary(part: EquationPart): boolean {
      return part.type === "unary";
    }

    function containsDecimal(x: EquationPart): boolean {
      if (x.type !== "number") { return false; }

      return x.value.indexOf(".") !== -1;
    }

    function constructNumber(char: NumberToken): EquationPart {
      return { type: 'number', value: [char] };
    }

    function appendNumber(last: EquationPart, char: NumberToken): EquationPart | null {
      if (last.type !== "number") { return null; }
      return { type: "number", value: last.value.concat(char) };
    }

    if (isOperator(last) || isLeftParenthesis(last)) {
      slice = eq;
      last = num("0");
    }

    const isDecimalChar = char === ".";

    // // Only allow 1 comma per digit
    if (containsDecimal(last) && isDecimalChar) { return; }

    if (isZero(last) && !isDecimalChar) {
      updateCurrent(slice.concat(constructNumber(char)));
    } else
      if (isUnary(last)) {
        updateCurrent(slice.concat(last).concat(constructNumber(char)));
      } else {
        const updated = appendNumber(last, char);

        if (!updated) {
          console.error("Unable to construct a valid number");
          return;
        }

        updateCurrent(slice.concat(updated));
      }
  }

  function computeAnswer(): void {
    const infix = closeOpenParentheses(stripLingeringOperators(current));
    const rpn = convertInfixToRPN(infix);
    const result = computeRPN(rpn);

    setHistory(infix);
    setCurrent(result);
    setIsAnswer(true);
  }

  function enterOperand(operator: Operator): void {
    const last = current[current.length - 1];

    if (isError(last)) { return; }

    if (operator === "-" && (isBaseState(current) || isNegatedBaseState(current))) {
      if (isBaseState(current)) {
        updateCurrent([unary()]);
      } else {
        updateCurrent([num("0")]);
      }

      return;
    }

    if (isLeftParenthesis(last)) {
      if (operator === "-") { updateCurrent(current.concat(unary())); }
      return;
    }

    const slice = current.slice(0, -1);

    if (isUnaryOperator(last)) {
      if (operator === "-") { return; }

      // A negation doesn't have a left operand, so it can't be replaced by an operator. Remove it instead
      const beforeLast = slice[slice.length - 1];

      if (!beforeLast) {
        updateCurrent([num("0")]);
      } else if (isOperator(beforeLast)) {
        updateCurrent(slice.slice(0, -1).concat(op(operator)));
      } else {
        updateCurrent(slice);
      }

      return;
    }

    if (isOperator(last)) {
      updateCurrent(slice.concat(op(operator)));
    } else {
      updateCurrent(current.concat(op(operator)));
    }
  }

  function enterParenthesis(symbol: GroupingSymbol): void {
    const last = current[current.length - 1];

    if (!last || isError(last)) { return; }

    if (symbol === "(") {
      if (isAnswer || isBaseState(current)) {
        updateCurrent([{ type: "grouping", value: "(" }]);
        return;
      }

      const eq = endsInOperand(current) ? current.concat(op("*")) : current;

      updateCurrent(eq.concat({ type: "grouping", value: "(" }));
      return;
    }

    if (openParenthesisCount(current) <= 0 || !endsInOperand(current)) { return; }

    updateCurrent(current.concat({ type: "grouping", value: ")" }));
  }

  function clickAllClear(): void {
    setHistory([]);
    updateCurrent([num("0")]);
  }

  function clickBackspace(): void {
    if (current.length === 0) { return; }

    const last = toEditable(current[current.length - 1]);

    // Like macOS, an answer or a math error can't be edited, only replaced or cleared
    if (isAnswer || isError(last)) { return; }

    const slice = current.slice(0, -1);
    let eq: Equation = slice;

    // A number loses its last character, every other part is removed as a whole
    if (last.type === "number") {
      const digits = last.value.slice(0, -1);

      if (digits.length === 1 && digits[0] === "-") {
        // Only the sign is left, keep it as a negation waiting for its number, e.g. "-5" -> "-"
        eq = slice.concat(unary());
      } else if (digits.length > 0) {
        eq = slice.concat({ type: "number", value: digits });
      }
    }

    updateCurrent(eq.length > 0 ? eq : [num("0")]);
  }

  function clickPercent(): void {
    const last = current[current.length - 1];

    // Only one percent per operand
    if (!last || isError(last) || isPostfixOperator(last)) { return; }

    // Nothing to take a percentage of, e.g. the equation ends in an operator
    if (lastOperandStart(current) === null) { return; }

    updateCurrent(current.concat({ type: "postfix", value: "percent" }));
  }

  function clickInverse(): void {
    const start = lastOperandStart(current);

    // Nothing to invert, e.g. the equation ends in an operator
    if (start === null) { return; }

    const before = current.slice(0, start);
    const operand = current[start];
    const previous = before[before.length - 1];

    // Already negated, either by this button or by entering a '-' in front of it
    if (previous && isUnaryOperator(previous)) {
      updateCurrent(before.slice(0, -1).concat(current.slice(start)));
      return;
    }

    // A plain number: flip its own sign
    if (operand.type === "number") {
      // Zero has no sign, but 0.5 does
      if (numberToJsNumber(operand.value) === 0) { return; }

      const isNegative = operand.value[0] === "-";
      const negated: Number = isNegative ? operand.value.slice(1) : ['-' as NumberToken].concat(operand.value);

      updateCurrent(before.concat({ ...operand, value: negated }, current.slice(start + 1)));
      return;
    }

    // A group: put a 'neg' operator in front of its '('
    updateCurrent(before.concat(unary(), current.slice(start)));
  }

  function onKeyDown(evt: KeyboardEvent): void {
    if (!application.compositor.getById(windowContext.id)?.focused) { return; }
    if (evt.metaKey || evt.ctrlKey || evt.altKey) { return; }
    if (isTypingInEditableElement(evt.target)) { return; }

    const key = evt.key;

    if (key in numberKeys) {
      enterNumber(numberKeys[key]);
    } else if (key in operatorKeys) {
      enterOperand(operatorKeys[key]);
    } else if (key === "(" || key === ")") {
      enterParenthesis(key);
    } else if (key === "%") {
      clickPercent();
    } else if (key === "Backspace" || key === "Delete") {
      clickBackspace();
    } else if (key === "Escape") {
      clickAllClear();
    } else if (key === "Enter" || key === "=") {
      computeAnswer();
    } else {
      return;
    }

    evt.preventDefault();
  }

  const latestKeyDownHandler = useRef(onKeyDown);
  useEffect(() => { latestKeyDownHandler.current = onKeyDown; });

  useEffect(() => {
    const listener = (evt: KeyboardEvent) => latestKeyDownHandler.current(evt);

    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const historyEquation = serializeEquation(history);
  const currentEquation = serializeEquation(current);

  return (
    <div className={styles['calculator']}>
      <div className={styles['content-screen']}>
        <div className="content">
          <span className={styles['result-history']}>{ historyEquation }</span>
          <span className={styles['result-current']}>{ currentEquation }</span>
        </div>
      </div>
      <div className={styles['keypad']}>
        <div className={styles['row']}>
          <button className={`system-button ${styles['button']}`} onClick={() => clickBackspace()}>&#8592;</button>
          <button className={`system-button ${styles['button']}`} onClick={() => clickAllClear()}>AC</button>
          <button className={`system-button ${styles['button']}`} onClick={() => clickPercent()}>%</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterOperand("/")}>&#247;</button>
        </div>

        <div className={styles['row']}>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("7")}>7</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("8")}>8</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("9")}>9</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterOperand("*")}>&#215;</button>
        </div>

        <div className={styles['row']}>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("4")}>4</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("5")}>5</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("6")}>6</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterOperand("-")}>-</button>
        </div>

        <div className={styles['row']}>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("1")}>1</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("2")}>2</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("3")}>3</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterOperand("+")}>+</button>
        </div>

        <div className={styles['row']}>
          <button className={`system-button ${styles['button']}`} onClick={() => clickInverse()}>inv</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("0")}>0</button>
          <button className={`system-button ${styles['button']}`} onClick={() => enterNumber(".")}>.</button>
          <button className={`system-button ${styles['button']}`} onClick={() => computeAnswer()}>=</button>
        </div>
      </div>
    </div>
  );
}
