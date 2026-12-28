import { isSafari } from "../renderer/util";

const MAX_TOUCH_DEVICE_PIXEL_RATIO = 2;

let supportsWebGL2: boolean | null = null;

export function detectWebGL2(): boolean {
  // Creating a context is expensive and browsers limit the amount of active contexts, so only check it once
  supportsWebGL2 ??= document.createElement('canvas').getContext('webgl2') !== null;

  return supportsWebGL2;
}

export function isDebug(): boolean {
  const query = window.location.search;
  const searchParams = new URLSearchParams(query);

  return searchParams.has('debug');
}

export function isMobileDevice(): boolean {
  return window.innerWidth < 500;
}

export function isTouchFirstDevice(): boolean {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches;
}

export function getRenderPixelRatio(): number {
  // The only known devices non-touch devices with a pixel-ratio > 1 are retina macs, so keep them at 1. As it looks perfectly fine on those displays
  // without having to stress the GPU
  if (!isTouchFirstDevice()) { return 1; }

  return Math.min(window.devicePixelRatio, MAX_TOUCH_DEVICE_PIXEL_RATIO);
}

export function getBrowserDimensions(): [number, number] {
  let width = window.innerWidth;
  let height = window.innerHeight;

  if (isSafari()) {
    // Safari on iOS (tested on only the physical iPhone 11 pro, and 14 pro in the simulator) renders off-center when a width/height is given that is not even.
    // Desktop Safari & iPad OS seems fine
    if (width & 0x01) { width++; }
    if (height & 0x01) { height++; }
  }

  return [width, height];
}

export async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
