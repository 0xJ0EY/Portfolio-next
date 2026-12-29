import { expect, it } from "vitest";
import { createShell } from "@/test/shell";

it("displays the message of the day, followed by an empty line", () => {
  expect(createShell().run('motd')).toEqual([
    'J-OS Generic alpha build, (C)1998 Joeysoft, bv.',
    'Authorized use only.',
    'All activity is monitored and may be reported.',
    ''
  ]);
});
