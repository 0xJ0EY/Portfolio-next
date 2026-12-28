import { useEffect, useEffectEvent, useRef } from "react";
import { SystemAPIs } from "../OperatingSystem";
import { SoundService } from "@/apis/Sound/Sound";

type AudioFragment = {
  onDown?: string,
  onUp?: string
};

const PointerPrimaryKey = "pointer_primary";
const PointerSecondaryKey = "pointer_secondary";

const PrimaryMouseButton = 0x00;

const SpaceBarKeyAudioFragments: AudioFragment[] = [
  { onDown: '/sounds/space_down_1.mp3', onUp: '/sounds/space_up_1.mp3' },
  { onDown: '/sounds/space_down_2.mp3', onUp: '/sounds/space_up_2.mp3' },
  { onDown: '/sounds/space_down_3.mp3', onUp: '/sounds/space_up_3.mp3' },
];

const ShiftKeyAudioFragments: AudioFragment[] = [
  { onDown: '/sounds/shift_down.mp3', onUp: '/sounds/shift_up.mp3' },
];

const RegularKeyAudioFragments: AudioFragment[] = [
  { onDown: '/sounds/key_down_1.mp3' },
  { onDown: '/sounds/key_down_2.mp3' },
];

const LeftMouseButtonAudioFragments: AudioFragment[] = [
  { onDown: '/sounds/left_mouse_down_1.mp3', onUp: '/sounds/left_mouse_up_1.mp3' },
  { onDown: '/sounds/left_mouse_down_2.mp3', onUp: '/sounds/left_mouse_up_2.mp3' },
  { onDown: '/sounds/left_mouse_down_3.mp3', onUp: '/sounds/left_mouse_up_3.mp3' },
];

const RightMouseButtonAudioFragments: AudioFragment[] = [
  { onDown: '/sounds/right_mouse_down_1.mp3', onUp: '/sounds/right_mouse_up_1.mp3' },
  { onDown: '/sounds/right_mouse_down_2.mp3', onUp: '/sounds/right_mouse_up_2.mp3' },
  { onDown: '/sounds/right_mouse_down_3.mp3', onUp: '/sounds/right_mouse_up_3.mp3' },
];

const AllAudioSources: string[] = [
  ...SpaceBarKeyAudioFragments,
  ...ShiftKeyAudioFragments,
  ...RegularKeyAudioFragments,
  ...LeftMouseButtonAudioFragments,
  ...RightMouseButtonAudioFragments,
].flatMap((fragment) => [fragment.onDown, fragment.onUp].filter((source): source is string => source !== undefined));

function chooseRandomAudioFragment(fragments: AudioFragment[]): AudioFragment {
  return fragments[Math.floor(Math.random() * fragments.length)];
}

function chooseRandomKeyboardAudioFragment(code: string): AudioFragment {
  switch (code) {
    case "Space": return chooseRandomAudioFragment(SpaceBarKeyAudioFragments);
    case "ShiftLeft":
    case "ShiftRight":
      return chooseRandomAudioFragment(ShiftKeyAudioFragments);
    default: return chooseRandomAudioFragment(RegularKeyAudioFragments);
  }
}

export function playKeyDownSound(soundService: SoundService, code: string): void {
  if (['VolumeUp', 'VolumeDown'].includes(code)) { return; }

  const sound = chooseRandomKeyboardAudioFragment(code);
  if (!sound.onDown) { return; }

  soundService.play(sound.onDown, 0.6);
}

export function PeripheralSounds(props: { apis: SystemAPIs }) {
  const soundService = props.apis.sound;

  const activeSounds = useRef<Record<string, AudioFragment>>({});

  const onKeyDown = useEffectEvent((evt: KeyboardEvent) => {
    if (evt.repeat) { return; }

    const code = evt.code;

    if (['VolumeUp', 'VolumeDown'].includes(code)) { return; }

    activeSounds.current[code] = chooseRandomKeyboardAudioFragment(code);

    const audioSource = activeSounds.current[code].onDown;

    if (audioSource) {
      soundService.play(audioSource, 0.6);
    }
  });

  const onKeyUp = useEffectEvent((evt: KeyboardEvent) => {
    if (evt.repeat) { return; }

    const code = evt.code;

    if (!activeSounds.current[code]) { return; }

    const audioSource = activeSounds.current[code].onUp;

    if (audioSource) {
      soundService.play(audioSource, 0.6);
    }
  });

  const onPointerDown = useEffectEvent((evt: PointerEvent) => {
    const key = evt.button === PrimaryMouseButton ? PointerPrimaryKey : PointerSecondaryKey;
    const fragments = evt.button === PrimaryMouseButton ? LeftMouseButtonAudioFragments : RightMouseButtonAudioFragments;

    activeSounds.current[key] = chooseRandomAudioFragment(fragments);
    const audioSource = activeSounds.current[key].onDown;

    if (audioSource) {
      soundService.play(audioSource, 1.0);
    }
  });

  const onPointerUp = useEffectEvent((evt: PointerEvent) => {
    const key = evt.button === PrimaryMouseButton ? PointerPrimaryKey : PointerSecondaryKey;

    if (!activeSounds.current[key]) { return; }

    const audioSource = activeSounds.current[key].onUp;
    if (audioSource) {
      soundService.play(audioSource, 1.0);
    }
  });

  useEffect(() => {
    soundService.preload(AllAudioSources);

    const handleKeyDown = (evt: KeyboardEvent) => onKeyDown(evt);
    const handleKeyUp = (evt: KeyboardEvent) => onKeyUp(evt);
    const handlePointerDown = (evt: PointerEvent) => onPointerDown(evt);
    const handlePointerUp = (evt: PointerEvent) => onPointerUp(evt);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);

      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [soundService]);

  return <></>;
}
