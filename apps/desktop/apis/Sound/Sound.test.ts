import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundService } from "./Sound";

function createGain() {
  return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
}

function createSourceNode() {
  return { buffer: null, loop: false, onended: null as (() => void) | null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
}

describe("SoundService", () => {
  // The first gain is the master volume, followed by a gain for every sound
  let gains: ReturnType<typeof createGain>[];
  let nodes: ReturnType<typeof createSourceNode>[];

  beforeEach(() => {
    gains = [];
    nodes = [];

    class FakeAudioContext {
      public state = "running";
      public destination = {};

      public decodeAudioData() { return Promise.resolve({}); }

      public createGain() {
        const gain = createGain();
        gains.push(gain);
        return gain;
      }

      public createBufferSource() {
        const node = createSourceNode();
        nodes.push(node);
        return node;
      }
    }

    vi.stubGlobal("window", { AudioContext: FakeAudioContext });
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("audio"))));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("notifies its observers when it is enabled or disabled", () => {
    const service = new SoundService();
    const observer = vi.fn();
    service.subscribe(observer);

    service.disable();
    expect(service.isEnabled()).toBe(false);

    service.enable();
    expect(service.isEnabled()).toBe(true);

    expect(observer.mock.calls).toEqual([[false], [true]]);
  });

  it("silences the master volume while disabled", () => {
    const service = new SoundService();
    service.play("/click.mp3");
    expect(gains[0].gain.value).toBe(1);

    service.disable();
    expect(gains[0].gain.value).toBe(0);
  });

  it("plays a sound once, or on repeat", async () => {
    const service = new SoundService();
    service.play("/click.mp3");
    service.playOnRepeat("/music.mp3");

    await vi.waitFor(() => expect(nodes).toHaveLength(2));

    expect(nodes.map((node) => node.loop)).toEqual([false, true]);
    for (const node of nodes) { expect(node.start).toHaveBeenCalledOnce(); }
  });

  it("only fetches a source once", async () => {
    const service = new SoundService();
    service.preload(["/click.mp3"]);
    service.play("/click.mp3");
    service.play("/click.mp3");

    await vi.waitFor(() => expect(nodes).toHaveLength(2));

    expect(fetch).toHaveBeenCalledExactlyOnceWith("/click.mp3");
  });

  it("restores the volume after unmuting", () => {
    const service = new SoundService();
    const index = service.play("/click.mp3", 0.5);
    const { gain } = gains[1];
    expect(gain.value).toBe(0.5);

    service.mute(index);
    service.volume(index, 0.8);
    expect(gain.value).toBe(0);

    service.unmute(index);
    expect(gain.value).toBe(0.8);
  });

  it("stops a playing sound", async () => {
    const service = new SoundService();
    const index = service.play("/click.mp3");
    await vi.waitFor(() => expect(nodes).toHaveLength(1));

    service.stop(index);

    expect(nodes[0].stop).toHaveBeenCalledOnce();
    expect(gains[1].disconnect).toHaveBeenCalledOnce();
  });

  it("doesn't start a sound that was stopped while loading", async () => {
    const service = new SoundService();
    service.stop(service.play("/click.mp3"));

    // Uses the same source, so it only starts after the stopped sound had its chance to
    service.play("/click.mp3");
    await vi.waitFor(() => expect(nodes).not.toHaveLength(0));

    expect(nodes).toHaveLength(1);
  });

  it("doesn't fail when audio isn't supported", () => {
    vi.stubGlobal("window", {});

    expect(() => new SoundService().play("/click.mp3")).not.toThrow();
  });
});
