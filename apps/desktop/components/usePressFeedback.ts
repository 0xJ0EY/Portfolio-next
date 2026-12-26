import { useEffect, useRef, useState } from "react";

const PressDuration = 150;

export function usePressFeedback(): [boolean, () => void] {
  const [pressed, setPressed] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  function showPress() {
    if (timeoutRef.current !== null) { window.clearTimeout(timeoutRef.current); }

    setPressed(true);
    timeoutRef.current = window.setTimeout(() => {
      setPressed(false);
      timeoutRef.current = null;
    }, PressDuration);
  }

  useEffect(() => () => {
    if (timeoutRef.current !== null) { window.clearTimeout(timeoutRef.current); }
  }, []);

  return [pressed, showPress];
}
