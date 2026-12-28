import { DragAndDropService } from "@/apis/DragAndDrop/DragAndDrop";
import { createBaseFileSystem } from "@/apis/FileSystem/FileSystem";
import { ScreenService } from "@/apis/Screen/ScreenService";
import { SoundService } from "@/apis/Sound/Sound";
import { SystemService } from "@/apis/System/System";
import { ApplicationManager } from "@/applications/ApplicationManager";
import type { SystemAPIs } from "@/components/OperatingSystem";
import { Window, WindowCompositor } from "@/components/WindowManagement/WindowCompositor";

// The same services as the OperatingSystem component sets up, but without rendering anything
export function createDesktop() {
  const fileSystem = createBaseFileSystem();
  const apis: SystemAPIs = {
    dragAndDrop: new DragAndDropService(),
    fileSystem,
    sound: new SoundService(),
    system: new SystemService(),
    screen: new ScreenService()
  };

  const compositor = new WindowCompositor();
  // Without a size there is no room to place multiple windows of the same application
  compositor.setSize(1280, 1024);

  const manager = new ApplicationManager(compositor, fileSystem, apis);

  const windowIds = new Set<number>();

  compositor.subscribe((evt) => {
    if (evt.event === 'create_window') { windowIds.add(evt.windowId); }
    if (evt.event === 'destroy_window') { windowIds.delete(evt.windowId); }
  });

  function windows(): Window[] {
    return [...windowIds].map(id => compositor.getById(id)).filter(window => window !== null);
  }

  return { apis, compositor, fileSystem, manager, windows };
}

export type TestDesktop = ReturnType<typeof createDesktop>;
