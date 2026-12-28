import { ApplicationManager } from "@/applications/ApplicationManager";
import { WindowCompositor } from "./WindowManagement/WindowCompositor";
import { DragAndDropService } from "@/apis/DragAndDrop/DragAndDrop";
import { FileSystem, addDebugAppToFileSystem, createBaseFileSystem, removeDebugAppFromFileSystem } from "@/apis/FileSystem/FileSystem";
import { RefObject, useEffect, useEffectEvent, useRef } from "react";
import { MenuBar } from "./MenuBar";
import { Desktop } from "./Desktop/Desktop";
import { Dock } from "./Dock/Dock";
import styles from './OperatingSystem.module.css';
import { DragAndDropView } from "./DragAndDropView";
import { parseMessageFromParent, sendRequestToParent } from "rpc";
import { Camera } from "@/data/Camera";
import { PointerCoordinates, TouchData } from "@/data/TouchData";
import { clamp, isPhoneSafari, isTouchMoveCamera, isTouchZoom } from "./util";
import { SoundService } from "@/apis/Sound/Sound";
import { SystemService } from "@/apis/System/System";
import { PeripheralSounds } from "./PeripheralSounds/PeripheralSounds";
import { ScreenService } from "@/apis/Screen/ScreenService";

const fileSystem = createBaseFileSystem();

const dragAndDrop = new DragAndDropService();
const sound = new SoundService();
const system = new SystemService();
const screen = new ScreenService();

export type SystemAPIs = {
  dragAndDrop: DragAndDropService,
  fileSystem: FileSystem,
  sound: SoundService,
  system: SystemService,
  screen: ScreenService
};

const apis: SystemAPIs = { dragAndDrop, fileSystem, sound, system, screen };

const windowCompositor = new WindowCompositor();
const applicationManager = new ApplicationManager(windowCompositor, fileSystem, apis);

function handleParentResponsesClosure(
  initialCamera: RefObject<Camera | null>,
  camera: RefObject<Camera | null>,
  apis: SystemAPIs
) {
  return function(event: MessageEvent) {
    const response = parseMessageFromParent(event);
    if (!response.ok) { return; }

    const value = response.value;

    switch (value.method) {
      case 'camera_zoom_distance_response': {
        initialCamera.current = Camera.handleParentResponse(value);
        camera.current = Camera.handleParentResponse(value);

        break;
      }

      case "enable_sound_message": {
        value.enabled ? apis.sound.enable() : apis.sound.disable();
        break;
      }

      case 'display_size': {
        apis.screen.setResolution(value.width, value.height);
        break;
      }
    }
  };
}

function clickedInteractiveWindowElement(element: HTMLElement): boolean {
  return element.hasAttribute('data-interactive-window');
}

export const OperatingSystem = () => {
  const ref = useRef<HTMLDivElement>(null);
  const touchOrigin = useRef<TouchData | null>(null);

  const initialCamera = useRef<Camera | null>(null);
  const camera = useRef<Camera | null>(null);

  const onTouchStart = useEffectEvent((evt: TouchEvent) => {
    if (isPhoneSafari()) {
      const target = clickedInteractiveWindowElement(evt.target as HTMLElement);
      if (target) { evt.preventDefault(); }
    }

    sendRequestToParent({ method: 'camera_zoom_distance_request' });

    if (evt.touches.length === 2) {
      touchOrigin.current = TouchData.fromTouchEvent('start', evt);
    }
  });

  function handleMoveCameraEvent(camera: Camera, coords: PointerCoordinates): [number, number] {
    if (touchOrigin.current === null) { return [0, 0]; }

    const sensitivity = 0.005;
    const originCoords = touchOrigin.current.pointerCoordinates();

    const vertical   = (coords.y - originCoords.y) * sensitivity;
    const horizontal = -(coords.x - originCoords.x) * sensitivity;

    return [camera.horizontalOffset + horizontal, camera.verticalOffset + vertical];
  }

  function handleZoomCameraEvent(camera: Camera, origin: TouchData, data: TouchData): number {
    const { min, max, current } = camera.zoom;

    const bb1 = origin.boundingBox();
    const bb2 = data.boundingBox();

    const zoomOffset = (bb2.diagonal() - bb1.diagonal()) * 0.01;
    const zoomDistance = current - zoomOffset;

    const clampedZoomDistance = clamp(zoomDistance, min, max);

    return clampedZoomDistance;
  }

  const onTouchMove = useEffectEvent((evt: TouchEvent) => {
    const data = TouchData.fromTouchEvent('move', evt);

    // We provide our own zooming of the page, by zoom/move the camera instead of the page
    // And it is not useful to send the single touches to the host window, so we don't
    if (evt.touches.length !== 2) { return; }
    if (touchOrigin.current === null) { return; }
    if (camera.current === null || initialCamera.current === null) { return; }

    const cam = camera.current;
    const initialCam = initialCamera.current;

    const origin = touchOrigin.current;

    if (isTouchMoveCamera(data)) {
      [cam.horizontalOffset, cam.verticalOffset] = handleMoveCameraEvent(initialCam, data.pointerCoordinates());
    }

    if (isTouchZoom(data)) {
      cam.currentZoom = handleZoomCameraEvent(initialCam, origin, data);
    }

    // Send *potential* camera state to parent
    sendRequestToParent({
      method: 'set_possible_camera_parameters_request',
      currentZoom: cam.currentZoom,
      horizontalOffset: cam.horizontalOffset,
      verticalOffset: cam.verticalOffset,
    });
  });

  const onTouchEnd = useEffectEvent((evt: TouchEvent) => {
    if (evt.touches.length !== 0) { return; }
    if (camera.current === null) { return; }

    const cam = camera.current;

    sendRequestToParent({
      method: 'set_camera_parameters_request',
      currentZoom: cam.currentZoom,
      verticalOffset: cam.verticalOffset,
      horizontalOffset: cam.horizontalOffset,
    });
  });

  // Replace the zooming of the browser with our own touch interaction
  useEffect(() => {
    if (!ref.current) { return; }
    const element = ref.current;

    const handleGestureStart = (evt: Event) => evt.preventDefault();
    const handleTouchStart = (evt: TouchEvent) => onTouchStart(evt);
    const handleTouchMove = (evt: TouchEvent) => onTouchMove(evt);
    const handleTouchEnd = (evt: TouchEvent) => onTouchEnd(evt);

    element.addEventListener('gesturestart', handleGestureStart, { passive: false });
    element.addEventListener('touchstart', handleTouchStart, { passive: false });
    element.addEventListener('touchmove', handleTouchMove, { passive: true });
    element.addEventListener('touchend', handleTouchEnd, { passive: true });

    return () => {
      element.removeEventListener('gesturestart', handleGestureStart);
      element.removeEventListener('touchstart', handleTouchStart);
      element.removeEventListener('touchmove', handleTouchMove);
      element.removeEventListener('touchend', handleTouchEnd);
    };
  }, []);

  useEffect(() => {
    system.init();

    if (system.isDebug()) { addDebugAppToFileSystem(fileSystem); }

    applicationManager.open('/Applications/Finder.app');
    applicationManager.open('/Applications/About.app');
    applicationManager.open('/Applications/EditText.app');

    const handleParentEvent = handleParentResponsesClosure(initialCamera, camera, apis);
    window.addEventListener('message', handleParentEvent, false);

    sendRequestToParent({ method: 'mounted' });

    return () => {
      // Needs to be done, due to this class also opening files in the application manager
      applicationManager.reset();
      windowCompositor.reset();

      if (system.isDebug()) { removeDebugAppFromFileSystem(fileSystem); }

      window.removeEventListener('message', handleParentEvent, false);
    };
  }, []);

  return <>
    <div ref={ref} className={styles.operatingSystem}>
      <MenuBar manager={applicationManager}/>
      <Desktop apis={apis} manager={applicationManager} windowCompositor={windowCompositor} />
      <Dock apis={apis} manager={applicationManager} windowCompositor={windowCompositor}></Dock>
      <DragAndDropView apis={apis}/>
      <PeripheralSounds apis={apis}/>
    </div>
  </>;
};
