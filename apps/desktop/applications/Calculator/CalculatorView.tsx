import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import styles from './CalculatorView.module.css';
import { useState } from "react";

type NumberToken = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | ',';
type OperandToken = '/' | '*' | '+' | '-' | '=';

export default function CalculatorApplicationView(props: WindowProps) {
  let [current, setCurrent] = useState<String[]>(["0"]);
  let [history, setHistory] = useState<String[]>(["50", "+", "50"]);

  let stack = []  

  function enterNumber(char: NumberToken): void {
    let last = current[current.length - 1];
    let slice = current.slice(0, current.length - 1) ?? [];

    if (isOperand(last)) {
      slice = slice.concat(last);
      last = "0";
    }

    let containsComma = last.indexOf(",") !== -1;
    let isComma = char === ",";

    // Only allow 1 comma per digit
    if (containsComma && isComma) { return; }

    if (last === "0" && !isComma) {
      setCurrent(slice.concat([char]));
    } else {
      setCurrent(slice.concat([last + char]));
    }
  }

  function isOperand(token: String): boolean {
    switch (token) {
      case '/':
      case '*':
      case '+':
      case '-':
      case '=':
        return true;
      default: return false;
    }
  }

  function isEqual(op: OperandToken): boolean {
    return op === "=";
  }

  function computeAnswer(): void {
    setHistory(current);
    setCurrent(["123"]);
  }

  function enterOperand(op: OperandToken): void {
    if (isEqual(op)) { computeAnswer(); return; }

    let last = current[current.length - 1];
    
    if (isOperand(last)) {
      let slice = current.slice(0, current.length - 1) ?? [];

      setCurrent(slice.concat([op]));
    } else {
      setCurrent(current.concat([op]));
    }
  }

  let historyEquation = history.join(' ');
  let currentEquation = current.join(' ');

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
        <button className={`system-button ${styles['button']}`}>&#8592;</button>
        <button className={`system-button ${styles['button']}`}>AC</button>
        <button className={`system-button ${styles['button']}`}>%</button>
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
        <button className={`system-button ${styles['button']}`}>inv</button>
        <button className={`system-button ${styles['button']}`} onClick={() => enterNumber("0")}>0</button>
        <button className={`system-button ${styles['button']}`} onClick={() => enterNumber(",")}>,</button>
        <button className={`system-button ${styles['button']}`} onClick={() => enterOperand("=")}>=</button>
      </div>
    </div>
    </div>
  );
}
