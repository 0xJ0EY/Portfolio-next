import { isSafari } from "../renderer/util";

const MAX_TOUCH_DEVICE_PIXEL_RATIO = 2;

export function detectWebGL2(): boolean {
  const canvas = document.createElement('canvas');

  return canvas.getContext('webgl2') !== null;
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
  if (!isTouchFirstDevice()) { return window.devicePixelRatio; }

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
