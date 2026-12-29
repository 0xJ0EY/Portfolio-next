import { vi } from "vitest";
import { stripAnsi } from "@/applications/Terminal/TerminalManager";
import { Shell } from "@/applications/Terminal/Shell";
import { createDesktop } from "./desktop";

const Home = '/Users/joey/';

// A shell without a terminal view, to test the output and the effects of the programs
export function createShell() {
  const desktop = createDesktop();
  const rawOutput: string[] = [];

  function writeResponse(response: string): void { rawOutput.push(response); }

  const shell = new Shell({
    clear: vi.fn(),
    refreshPrompt: vi.fn(),
    writeResponse,
    writeResponseLines: (lines) => { lines.forEach(writeResponse); },
    resetResponseLines: vi.fn(),
    getResponseLines: () => [],
    enableOutput: vi.fn(),
    disableOutput: vi.fn()
  }, desktop.manager, desktop.apis);

  // Includes the ANSI codes for the colors
  function runRaw(command: string): string[] {
    rawOutput.length = 0;
    shell.process(command);

    return [...rawOutput];
  }

  function run(command: string): string[] {
    return runRaw(command).map(stripAnsi);
  }

  // The path is relative to the home directory, unless it starts with a slash
  function exists(path: string): boolean {
    return desktop.fileSystem.getNode(path.startsWith('/') ? path : Home + path).ok;
  }

  return { desktop, shell, run, runRaw, exists };
}

export type TestShell = ReturnType<typeof createShell>;
