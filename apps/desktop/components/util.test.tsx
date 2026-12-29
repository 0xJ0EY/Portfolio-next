// @vitest-environment jsdom
import { act, cleanup, render, screen as page } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScreenService } from "@/apis/Screen/ScreenService";
import { TouchData, TouchElement } from "@/data/TouchData";
import {
  clamp,
  isEmail,
  isEmpty,
  isFirefox,
  isPhoneSafari,
  isSafari,
  isTouchMoveCamera,
  isTouchZoom,
  minimumDigits,
  useNeedsMobileView
} from "./util";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("clamp", () => {
  it.each([[-1, 0], [0, 0], [5, 5], [10, 10], [11, 10]])("limits %d to %d", (value, expected) => {
    expect(clamp(value, 0, 10)).toBe(expected);
  });
});

describe("minimumDigits", () => {
  it.each([[5, '05'], [0, '00'], [12, '12'], [123, '123']])("formats %d as %s", (value, expected) => {
    expect(minimumDigits(value, 2)).toBe(expected);
  });
});

describe("touch gestures", () => {
  it.each([
    [1, false, false],
    [2, true, true],
    [3, true, false],
    [4, false, false]
  ])("handles %d fingers", (amount, movesCamera, zooms) => {
    const touches = Array.from({ length: amount }, () => new TouchElement(0, 0));
    const data = new TouchData('move', touches);

    expect(isTouchMoveCamera(data)).toBe(movesCamera);
    expect(isTouchZoom(data)).toBe(zooms);
  });
});

describe("browser detection", () => {
  const AppleWebKit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';

  it.each([
    ["Firefox", 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0', 'firefox'],
    ["Chrome", 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', null],
    ["Chrome on Android", 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36', null],
    ["Safari on a Mac or iPad", `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${AppleWebKit} Version/17.1 Safari/605.1.15`, 'safari'],
    ["Safari on an iPhone", `Mozilla/5.0 (iPhone; CPU iPhone OS 17_0_3 like Mac OS X) ${AppleWebKit} Version/17.0.1 Mobile/15E148 Safari/604.1`, 'phone-safari']
  ])("recognizes %s", (_, userAgent, expected) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);

    expect(isFirefox()).toBe(expected === 'firefox');
    expect(isSafari()).toBe(expected === 'safari' || expected === 'phone-safari');
    expect(isPhoneSafari()).toBe(expected === 'phone-safari');
  });
});

describe("text validation", () => {
  it("only sees text without any characters as empty", () => {
    expect(isEmpty('')).toBe(true);
    expect(isEmpty(' ')).toBe(false);
  });

  it.each([
    ['someone@example.com', true],
    ['someone@example', false],
    ['example.com', false],
    ['@example.com', false],
    ['someone@ example.com', false]
  ])("validates the email address: %s", (email, expected) => {
    expect(isEmail(email)).toBe(expected);
  });
});

describe("useNeedsMobileView", () => {
  function View({ service }: { service: ScreenService }) {
    return <p>needs mobile view: {String(useNeedsMobileView(service))}</p>;
  }

  function createService(width: number): ScreenService {
    const service = new ScreenService();
    service.setResolution(width, 800);

    return service;
  }

  function content(): string | null {
    return page.getByText(/needs mobile view/).textContent;
  }

  it("uses the desktop view as long as the resolution is unknown", () => {
    render(<View service={new ScreenService()} />);

    expect(content()).toBe('needs mobile view: false');
  });

  it("follows the resolution of the screen", () => {
    const service = createService(1280);
    render(<View service={service} />);
    expect(content()).toBe('needs mobile view: false');

    act(() => { service.setResolution(400, 800); });
    expect(content()).toBe('needs mobile view: true');
  });

  it("follows another screen once that is given", () => {
    const service = createService(1280);
    const { rerender } = render(<View service={createService(1280)} />);
    rerender(<View service={service} />);

    act(() => { service.setResolution(400, 800); });

    expect(content()).toBe('needs mobile view: true');
  });

  it("always renders the desktop view on the server", () => {
    // Separates the text and the value with a comment, as these are separate nodes
    expect(renderToString(<View service={createService(400)} />)).toBe('<p>needs mobile view: <!-- -->false</p>');
  });
});
