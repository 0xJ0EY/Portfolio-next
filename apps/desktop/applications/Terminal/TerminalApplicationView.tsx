import { WindowProps } from '@/components/WindowManagement/WindowCompositor';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { TerminalManager } from './TerminalManager';

export interface TerminalConnector {
  clear(): void,
  refreshPrompt(): void,
  writeResponse(response: string): void,
  writeResponseLines(lines: string[]): void,

  resetResponseLines(): void,
  getResponseLines(): string[],

  enableOutput(): void,
  disableOutput(): void
}

export default function TerminalApplicationView(props: WindowProps) {
  const { application, windowContext } = props;

  const terminal = useRef<Terminal | null>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<boolean>(false);

  const onWindowFocus = useEffectEvent(() => {
    if (loaded && terminal.current) {
      terminal.current.focus();
    }
  });

  useEffect(() => {
    if (!terminalRef.current) { return; }

    terminal.current = new Terminal();
    const manager = new TerminalManager(
      terminal.current,
      terminalRef.current,
      application.manager,
      application.apis
    );

    manager.bind();

    let focusTimeout: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = application.compositor.subscribeWithFilter(
      windowContext.id,
      (evt) => evt.event === 'focus_window',
      () => {
        // The window gets focused while the pointer is still being pressed, after which the browser moves the focus away again.
        // And a minimized window isn't visible yet. So wait until that is done, before focusing the terminal
        clearTimeout(focusTimeout);
        focusTimeout = setTimeout(() => onWindowFocus(), 0);
      }
    );

    setLoaded(true);

    return () => {
      clearTimeout(focusTimeout);
      manager.dispose();
      unsubscribe();
    };
  }, [application, windowContext.id]);

  useEffect(() => {
    if (loaded && terminal.current) {
      terminal.current.focus();
    }
  }, [loaded]);

  return (
    <div ref={terminalRef} style={{ height: '100%', width: '100%', background: '#000' }}></div>
  );
}
