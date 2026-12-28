import { ObserverSubject } from "@/data/Observer";

type AudioOutput = {
  context: AudioContext,
  master: GainNode
};

type ActiveSound = {
  gain: GainNode,
  node: AudioBufferSourceNode | null,
  volume: number,
  muted: boolean,
  stopped: boolean
};

export class SoundService extends ObserverSubject<boolean> {
  private enabled = true;

  private index = 0;
  private activeSounds = new Map<number, ActiveSound>();

  private output: AudioOutput | null = null;
  private fetchedSources = new Map<string, Promise<ArrayBuffer | null>>();
  private decodedSources = new Map<string, Promise<AudioBuffer | null>>();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public enable(): void {
    this.enabled = true;
    this.notifyEnabledStatus();
    this.applyMasterVolume();
  }

  public disable(): void {
    this.enabled = false;
    this.notifyEnabledStatus();
    this.applyMasterVolume();
  }

  private notifyEnabledStatus(): void {
    this.notify(this.enabled);
  }

  private applyMasterVolume(): void {
    if (!this.output) { return; }

    this.output.master.gain.value = this.enabled ? 1.0 : 0.0;
  }

  private getOutput(): AudioOutput | null {
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') { return null; }

    if (!this.output) {
      const context = new AudioContext({ latencyHint: 'interactive' });
      const master = context.createGain();
      master.connect(context.destination);

      this.output = { context, master };
      this.applyMasterVolume();

      for (const source of this.fetchedSources.keys()) {
        void this.decodeSource(context, source);
      }
    }

    if (this.output.context.state === 'suspended') {
      this.output.context.resume().catch(() => {});
    }

    return this.output;
  }

  private fetchSource(source: string): Promise<ArrayBuffer | null> {
    const cached = this.fetchedSources.get(source);
    if (cached) { return cached; }

    const request = fetch(source)
      .then((response) => response.ok ? response.arrayBuffer() : null)
      .catch(() => null);

    this.fetchedSources.set(source, request);

    return request;
  }

  private decodeSource(context: AudioContext, source: string): Promise<AudioBuffer | null> {
    const cached = this.decodedSources.get(source);
    if (cached) { return cached; }

    const decoding = this.fetchSource(source)
      .then((data) => data ? context.decodeAudioData(data) : null)
      .catch(() => {
        console.error(`Cannot decode audio: ${source}`);
        return null;
      });

    this.decodedSources.set(source, decoding);

    return decoding;
  }

  public preload(sources: string[]): void {
    for (const source of sources) {
      if (this.output) {
        void this.decodeSource(this.output.context, source);
      } else {
        void this.fetchSource(source);
      }
    }
  }

  private applySoundVolume(sound: ActiveSound): void {
    sound.gain.gain.value = sound.muted ? 0.0 : sound.volume;
  }

  public mute(index: number): void {
    const sound = this.activeSounds.get(index);
    if (!sound) { return; }

    sound.muted = true;
    this.applySoundVolume(sound);
  }

  public unmute(index: number): void {
    const sound = this.activeSounds.get(index);
    if (!sound) { return; }

    sound.muted = false;
    this.applySoundVolume(sound);
  }

  public volume(index: number, volume: number): void {
    const sound = this.activeSounds.get(index);
    if (!sound) { return; }

    sound.volume = volume;
    this.applySoundVolume(sound);
  }

  private release(index: number, sound: ActiveSound): void {
    sound.stopped = true;
    sound.gain.disconnect();

    if (this.activeSounds.get(index) === sound) {
      this.activeSounds.delete(index);
    }
  }

  public stop(index: number): void {
    const sound = this.activeSounds.get(index);
    if (!sound) { return; }

    sound.node?.stop();
    this.release(index, sound);
  }

  public clear(): void {
    for (const index of [...this.activeSounds.keys()]) {
      this.stop(index);
    }

    this.index = 0;
  }

  public play(source: string, volume: number = 1.0): number {
    return this.start(source, volume, false);
  }

  public playOnRepeat(source: string, volume: number = 1.0): number {
    return this.start(source, volume, true);
  }

  private start(source: string, volume: number, loop: boolean): number {
    const index = this.index++;

    const output = this.getOutput();
    if (!output) { return index; }

    const gain = output.context.createGain();
    gain.connect(output.master);

    const sound: ActiveSound = { gain, node: null, volume, muted: false, stopped: false };
    this.applySoundVolume(sound);
    this.activeSounds.set(index, sound);

    this.decodeSource(output.context, source).then((buffer) => {
      if (sound.stopped) { return; }
      if (!buffer) { this.release(index, sound); return; }

      const node = output.context.createBufferSource();
      node.buffer = buffer;
      node.loop = loop;
      node.connect(gain);
      node.onended = () => this.release(index, sound);
      node.start();

      sound.node = node;
    }).catch((error: unknown) => {
      console.error(`Cannot play audio: ${source}`, error);
      this.release(index, sound);
    });

    return index;
  }
}
