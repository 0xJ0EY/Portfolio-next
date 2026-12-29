// @vitest-environment jsdom
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addDebugAppToFileSystem } from "@/apis/FileSystem/FileSystem";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import DebugApplicationView from "./DebugApplicationView";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("plays a sound when clicking on the button", () => {
  const desktop = createDesktop();
  const play = vi.spyOn(desktop.apis.sound, "play");
  addDebugAppToFileSystem(desktop.fileSystem);

  openView(desktop, '/Applications/Debug.app', DebugApplicationView);
  fireEvent.click(screen.getByRole("button"));

  expect(play).toHaveBeenCalledExactlyOnceWith('/sounds/meow.mp3', 0.25);
});

it.each([
  ['locally', undefined, 'http://192.168.178.134:8080/waifu?t=1234'],
  ['when deployed', 'production', 'https://waifu.joeyderuiter.me/waifu?t=1234']
])("shows an image that isn't cached %s", (_, environment, url) => {
  vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', environment);
  vi.useFakeTimers({ now: 1234 });

  const desktop = createDesktop();
  addDebugAppToFileSystem(desktop.fileSystem);
  openView(desktop, '/Applications/Debug.app', DebugApplicationView);

  const image = screen.getByRole("button").nextElementSibling as HTMLElement;
  expect(image.style.backgroundImage).toBe(`url("${url}")`);
});
