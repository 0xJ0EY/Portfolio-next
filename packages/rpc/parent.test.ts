import { describe, expect, it, vi } from "vitest";
import { parseRequestFromChild, sendMessageToChild } from "./parent";
import { MessageFromParent, RequestToParent } from "./structure";

describe("parseRequestFromChild", () => {
  const requests: RequestToParent[] = [
    { method: "mounted" },
    { method: "camera_zoom_distance_request" },
    {
      method: "set_possible_camera_parameters_request",
      currentZoom: 1,
      horizontalOffset: 2,
      verticalOffset: 3
    },
    {
      method: "set_camera_parameters_request",
      currentZoom: 1,
      horizontalOffset: 2,
      verticalOffset: 3
    },
    {
      method: "touch_interaction_request",
      data: { source: "move", touches: [{ x: 10, y: 20 }] }
    }
  ];

  it.each(requests)("parses $method", (request) => {
    const result = parseRequestFromChild(new MessageEvent("message", { data: request }));

    expect(result).toEqual({ ok: true, value: request });
  });

  it.each([
    ["an unknown method", { method: "unknown" }],
    ["a missing method", {}],
    ["a message that is meant for the child", { method: "display_size", width: 1920, height: 1080 }]
  ])("returns an error for %s", (_, data) => {
    const result = parseRequestFromChild(new MessageEvent("message", { data }));

    expect(result).toEqual({ ok: false, value: new Error("Not a deserializable data structure") });
  });
});

describe("sendMessageToChild", () => {
  const message: MessageFromParent = { method: "enable_sound_message", enabled: true };

  it("posts the message to the target window", () => {
    const postMessage = vi.fn();

    sendMessageToChild({ postMessage } as unknown as Window, message);

    expect(postMessage).toHaveBeenCalledExactlyOnceWith(message, "*");
  });

  it("does nothing when there is no target window", () => {
    expect(() => sendMessageToChild(null, message)).not.toThrow();
  });
});
