import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundService } from "./Sound";

function createGain() {
  return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
}

// Shared by all the nodes, so a test can let them fail to start
const onStart = vi.fn();

function createSourceNode() {
  return { buffer: null, loop: false, onended: null as (() => void) | null, connect: vi.fn(), start: vi.fn(() => { onStart(); }), stop: vi.fn() };
}

describe("SoundService", () => {
  // The first gain is the master volume, followed by a gain for every sound
  let gains: ReturnType<typeof createGain>[];
  let nodes: ReturnType<typeof createSourceNode>[];

  const speakers = {};
  const decodeAudioData = vi.fn();
  const resume = vi.fn();
  let initialState: AudioContextState;

  beforeEach(() => {
    gains = [];
    nodes = [];

    initialState = "running";
    decodeAudioData.mockReset().mockImplementation(() => Promise.resolve({}));
    onStart.mockReset();
    resume.mockReset().mockImplementation(() => Promise.resolve());

    class FakeAudioContext {
      public state = initialState;
      public destination = speakers;
      public decodeAudioData = decodeAudioData;
      public resume = resume;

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
    vi.restoreAllMocks();
  });

  async function playUntilStarted(service: SoundService, source: string = "/click.mp3"): Promise<number> {
    const amount = nodes.length;
    const index = service.play(source);
    await vi.waitFor(() => expect(nodes).toHaveLength(amount + 1));

    return index;
  }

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

    service.enable();
    expect(gains[0].gain.value).toBe(1);
  });

  it("stays silent when it is disabled before the first sound", () => {
    const service = new SoundService();
    service.disable();
    service.play("/click.mp3");

    expect(gains[0].gain.value).toBe(0);
  });

  it("sends every sound through the master volume to the speakers", async () => {
    const service = new SoundService();
    await playUntilStarted(service);
    await playUntilStarted(service);

    const [master, ...sounds] = gains;
    expect(master.connect).toHaveBeenCalledExactlyOnceWith(speakers);
    expect(sounds).toHaveLength(2);

    for (const [index, sound] of sounds.entries()) {
      expect(sound.connect).toHaveBeenCalledExactlyOnceWith(master);
      expect(nodes[index].connect).toHaveBeenCalledExactlyOnceWith(sound);
    }
  });

  it("resumes the audio when the browser has suspended it", () => {
    new SoundService().play("/click.mp3");
    expect(resume).not.toHaveBeenCalled();

    initialState = "suspended";
    new SoundService().play("/click.mp3");
    expect(resume).toHaveBeenCalledOnce();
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
    expect(decodeAudioData).toHaveBeenCalledOnce();
  });

  it("preloads the sources before they are played", async () => {
    const service = new SoundService();

    // Browsers only allow audio after an interaction, so until the first sound it can only be fetched
    service.preload(["/click.mp3", "/music.mp3"]);
    expect(vi.mocked(fetch).mock.calls).toEqual([["/click.mp3"], ["/music.mp3"]]);
    expect(gains).toHaveLength(0);

    await playUntilStarted(service);
    expect(decodeAudioData).toHaveBeenCalledTimes(2);

    service.preload(["/startup.mp3"]);
    await vi.waitFor(() => expect(decodeAudioData).toHaveBeenCalledTimes(3));
    expect(fetch).toHaveBeenLastCalledWith("/startup.mp3");
  });

  it("restores the volume after unmuting", () => {
    const service = new SoundService();
    const index = service.play("/click.mp3", 0.5);
    const { gain } = gains[1];
    expect(gain.value).toBe(0.5);

    service.mute(index);
    expect(gain.value).toBe(0);

    service.volume(index, 0.8);
    expect(gain.value).toBe(0);

    service.unmute(index);
    expect(gain.value).toBe(0.8);

    service.volume(index, 0.3);
    expect(gain.value).toBe(0.3);
  });

  it("only changes the volume of the given sound", () => {
    const service = new SoundService();
    const [first, second] = [service.play("/click.mp3"), service.play("/click.mp3")];
    expect([first, second]).toEqual([0, 1]);

    service.mute(second);

    expect(gains.map(({ gain }) => gain.value)).toEqual([1, 1, 0]);
  });

  it("ignores sounds that don't exist", () => {
    const service = new SoundService();

    expect(() => {
      service.mute(99);
      service.unmute(99);
      service.volume(99, 0.5);
      service.stop(99);
    }).not.toThrow();
  });

  it("stops a playing sound", async () => {
    const service = new SoundService();
    const index = await playUntilStarted(service);

    service.stop(index);
    // It is already stopped, so this shouldn't do anything
    service.stop(index);

    expect(nodes[0].stop).toHaveBeenCalledOnce();
    expect(gains[1].disconnect).toHaveBeenCalledOnce();
  });

  it("cleans up a sound once it has ended", async () => {
    const service = new SoundService();
    const index = await playUntilStarted(service);

    nodes[0].onended?.();
    expect(gains[1].disconnect).toHaveBeenCalledOnce();

    service.stop(index);
    expect(nodes[0].stop).not.toHaveBeenCalled();
  });

  it("stops all the sounds when it is cleared", async () => {
    const service = new SoundService();
    await playUntilStarted(service);
    await playUntilStarted(service);

    service.clear();

    for (const node of nodes) { expect(node.stop).toHaveBeenCalledOnce(); }
  });

  it("can still stop a new sound when a cleared sound with the same index ends", async () => {
    const service = new SoundService();
    const previous = await playUntilStarted(service);
    service.clear();
    const current = await playUntilStarted(service);
    expect(current).toBe(previous);

    // Browsers inform about the end of a stopped sound at a later moment
    nodes[0].onended?.();
    service.stop(current);

    expect(nodes[1].stop).toHaveBeenCalledOnce();
  });

  describe("sounds that can't be played", () => {
    beforeEach(() => {
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    it.each([
      ["doesn't exist", () => { vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 404 })); }],
      ["can't be fetched", () => { vi.mocked(fetch).mockRejectedValue(new Error("offline")); }],
      ["can't be decoded", () => { decodeAudioData.mockRejectedValue(new Error("unknown format")); }]
    ])("cleans up a sound that %s", async (_, fail) => {
      fail();
      new SoundService().play("/broken.mp3");

      await vi.waitFor(() => expect(gains[1].disconnect).toHaveBeenCalledOnce());
      expect(nodes).toHaveLength(0);
    });

    it("cleans up a sound that fails to start", async () => {
      onStart.mockImplementation(() => { throw new Error("no audio device"); });
      new SoundService().play("/click.mp3");

      await vi.waitFor(() => expect(gains[1].disconnect).toHaveBeenCalledOnce());
    });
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

  it("doesn't fail outside of the browser", () => {
    vi.stubGlobal("window", undefined);

    expect(() => new SoundService().play("/click.mp3")).not.toThrow();
  });
});
