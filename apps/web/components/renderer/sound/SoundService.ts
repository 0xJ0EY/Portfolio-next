import { sendMessageToIframe } from "../util";

export type SoundServiceObserver = (enabled: boolean) => void;
export type SoundServiceAction = () => void;

export class SoundService {
  private observers: (SoundServiceObserver)[] = [];
  private enabled: boolean = false;

  private index = 0;
  private activeAudio = new Map<number, HTMLAudioElement>();

  private notifyOtherWebpage(enabled: boolean) {
    sendMessageToIframe({ method: 'enable_sound_message', enabled });
  }

  private notify(status: boolean): void {
    for (const listener of this.observers) {
      listener(status);
    }
  }

  public enable(): void {
    this.enabled = true;
    this.unmuteAll();
    this.notify(this.enabled);
    this.notifyOtherWebpage(this.enabled);
  }

  public disable(): void {
    this.enabled = false;
    this.muteAll();
    this.notify(this.enabled);
    this.notifyOtherWebpage(this.enabled);
  }

  public mute(index: number): void {
    const audio = this.activeAudio.get(index);

    if (!audio) { return; }

    audio.muted = true;
  }

  public unmute(index: number): void {
    const audio = this.activeAudio.get(index);

    if (!audio) { return; }

    audio.muted = false;
  }

  public volume(index: number, volume: number): void {
    const audio = this.activeAudio.get(index);

    if (!audio) { return; }

    audio.volume = volume;
  }

  // NOTE(Joey): Due to how the Audio interface only mutes and unmutes its own "audio" and not other audio elements that might be
  // toggled by the isEnabled status. Having these methods public might give the wrong impression, so we refrain from that.
  private muteAll(): void {
    for (const key of this.activeAudio.keys()) {
      this.mute(key);
    }
  }

  private unmuteAll(): void {
    for (const key of this.activeAudio.keys()) {
      this.unmute(key);
    }
  }

  public stop(index: number): void {
    const audio = this.activeAudio.get(index);

    if (!audio) { return; }

    audio.pause();
    this.activeAudio.delete(index);
  }

  public clear(): void {
    for (const audio of this.activeAudio.values()) {
      audio.pause();
    }

    this.index = 0;
    this.activeAudio.clear();
  }

  private startPlayback(audio: HTMLAudioElement): void {
    audio.play().catch((error: unknown) => {
      // Stopping audio before it has started playing rejects with an AbortError, which is expected
      if (error instanceof DOMException && error.name === 'AbortError') { return; }

      console.warn(`Unable to play ${audio.src}`, error);
    });
  }

  public play(source: string, volume: number = 1.0): number {
    const currentIndex = this.index++;

    const audio = new Audio(source);
    audio.volume = volume;
    audio.muted = !this.enabled;
    this.startPlayback(audio);

    this.activeAudio.set(currentIndex, audio);
    audio.addEventListener('ended', () => { this.activeAudio.delete(currentIndex); });

    return currentIndex;
  }

  public playOnRepeat(source: string, volume: number = 1.0): number {
    const currentIndex = this.index++;

    const audio = new Audio(source);
    audio.volume = volume;
    audio.muted = !this.enabled;
    this.startPlayback(audio);

    this.activeAudio.set(currentIndex, audio);

    audio.addEventListener('ended', () => {
      const activeAudio = this.activeAudio.get(currentIndex);

      if (activeAudio) { this.startPlayback(activeAudio); }
    });

    return currentIndex;
  }

  public subscribe(listener: SoundServiceObserver): SoundServiceAction {
    this.observers.push(listener);

    return () => { this.unsubscribe(listener); };
  }

  public unsubscribe(listener: SoundServiceObserver): void {
    for (const [index, observer] of this.observers.entries()) {
      if (observer === listener) {
        this.observers.splice(index, 1);
        return;
      }
    }
  }
}
