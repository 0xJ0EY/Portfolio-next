import { greenBright, white } from "ansi-colors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createShell } from "@/test/shell";

const LogoWidth = 30;

describe("neofetch", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 1024 });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("displays the information about the system next to the logo", () => {
    const { run, shell } = createShell();
    shell.changeHostname('test-host');

    const information = run('neofetch').map(line => line.slice(LogoWidth).trim()).filter(line => line.length > 0);

    expect(information).toEqual([
      'joey@test-host',
      '===============',
      'OS: j-os 1.0.0',
      'Host: j-system 10.0',
      'Kernel: 1.0.0',
      'Uptime: A long time',
      'Shell: jsh 0.5',
      'Resolution: 1280x1024'
    ]);
  });

  it("has a logo with the same width on every line, so the information is aligned", () => {
    const lines = createShell().run('neofetch');

    expect(lines).toHaveLength(19);

    // The logo consists of braille characters
    for (const line of lines) { expect(line).toMatch(new RegExp(`^[\\u2800-\\u28ff]{${LogoWidth}}( |$)`)); }
  });

  it("highlights the names of the information", () => {
    const lines = createShell().runRaw('neofetch');

    expect(lines.some(line => line.endsWith(`${greenBright('OS:')} ${white('j-os 1.0.0')}`))).toBe(true);
  });
});
