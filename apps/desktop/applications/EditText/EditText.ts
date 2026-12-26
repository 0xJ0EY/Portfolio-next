import { SystemAPIs } from "@/components/OperatingSystem";
import { LocalWindowCompositor } from "@/components/WindowManagement/LocalWindowCompositor";
import { Application, ApplicationConfig, MenuEntry } from "../ApplicationManager";
import { LocalApplicationManager } from "../LocalApplicationManager";
import { WindowContext } from "@/components/WindowManagement/WindowCompositor";
import { ApplicationEvent } from "../ApplicationEvents";
import dynamic from 'next/dynamic';

const View = dynamic(() => import('./EditTextView'));

export class EditTextConfig implements ApplicationConfig {
  public readonly displayName = 'EditText';
  public readonly dockPriority = null;
  public readonly path = '/Applications/';
  public readonly appName = 'EditText.app';
  public readonly appIcon = { src: '/icons/file-icon.png', alt: 'EditText application' };
  public readonly entrypoint = (
    compositor: LocalWindowCompositor,
    manager: LocalApplicationManager,
    apis: SystemAPIs
  ) => new EditTextApplication(compositor, manager, apis);
}

export const editTextConfig = new EditTextConfig();

export class EditTextApplication extends Application {
  config(): ApplicationConfig {
    return editTextConfig;
  }

  menuEntries(): MenuEntry[] {
    return [{
      displayOptions: { boldText: true },
      name: 'EditText',
      items: []
    }];
  }

  on(event: ApplicationEvent, windowContext?: WindowContext | undefined): void {
    this.baseHandler(event, windowContext);

    if (event.kind === 'application-open') {
      this.compositor.open({
        x: 180,
        y: 120,
        height: 520,
        width: 640,
        title: 'EditText',
        application: this,
        args: event.args,
        generator: () => { return View; }
      });
    };
  }
}
