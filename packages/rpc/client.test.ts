import { afterEach, describe, expect, it, vi } from "vitest";
import { parseMessageFromParent, sendRequest, sendRequestToParent } from "./client";
import { MessageFromParent } from "./structure";

function createWindow() {
  const postMessage = vi.fn();

  return { target: { postMessage } as unknown as Window, postMessage };
}

describe("parseMessageFromParent", () => {
  const messages: MessageFromParent[] = [
    {
      method: "camera_zoom_distance_response",
      min_distance: 1,
      max_distance: 2,
      current_distance: 3,
      horizontal_offset: 4,
      max_horizontal_offset: 5,
      vertical_offset: 6,
      max_vertical_offset: 7
    },
    { method: "enable_sound_message", enabled: false },
    { method: "display_size", width: 1920, height: 1080 }
  ];

  it.each(messages)("parses $method", (message) => {
    const result = parseMessageFromParent(new MessageEvent("message", { data: message }));

    expect(result).toEqual({ ok: true, value: message });
  });

  it("drops properties that aren't part of the message", () => {
    const data = { method: "display_size", width: 1920, height: 1080, unknown: true };
    const result = parseMessageFromParent(new MessageEvent("message", { data }));

    expect(result.value).not.toHaveProperty("unknown");
  });

  it.each([
    ["an unknown method", { method: "unknown" }],
    ["a missing method", {}],
    ["a request that is meant for the parent", { method: "mounted" }]
  ])("returns an error for %s", (_, data) => {
    const result = parseMessageFromParent(new MessageEvent("message", { data }));

    expect(result).toEqual({ ok: false, value: new Error("Not a deserializable data structure") });
  });
});

describe("sendRequest", () => {
  it("posts the request to the target window", () => {
    const { target, postMessage } = createWindow();

    sendRequest(target, { method: "mounted" });

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ method: "mounted" }, "*");
  });
});

describe("sendRequestToParent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the request to the top window", () => {
    const { target, postMessage } = createWindow();
    vi.stubGlobal("window", { top: target });

    sendRequestToParent({ method: "mounted" });

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ method: "mounted" }, "*");
  });

  it("throws when there is no top window", () => {
    vi.stubGlobal("window", { top: null });

    expect(() => sendRequestToParent({ method: "mounted" })).toThrow("Can not send a message to the parent");
  });
});
