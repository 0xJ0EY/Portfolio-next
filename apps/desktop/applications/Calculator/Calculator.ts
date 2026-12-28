import { Window, WindowContext } from "@/components/WindowManagement/WindowCompositor";
import { ApplicationEvent, ApplicationOpenEvent } from "../ApplicationEvents";
import { Application, ApplicationConfig, MenuEntry } from "../ApplicationManager";
import { SystemAPIs } from "@/components/OperatingSystem";
import { LocalWindowCompositor } from "@/components/WindowManagement/LocalWindowCompositor";
import { LocalApplicationManager } from "../LocalApplicationManager";
import dynamic from 'next/dynamic';

const View = dynamic(() => import('./CalculatorView'));

export class CalculatorConfig implements ApplicationConfig {
  public readonly displayName = 'Calculator';
  public readonly dockPriority = null;
  public readonly path = '/Applications/';
  public readonly appName = 'Calculator.app';
  public readonly appIcon = { src: '/icons/calculator-icon.png', alt: 'Calculator application' };
  public readonly entrypoint = (
    compositor: LocalWindowCompositor,
    manager: LocalApplicationManager,
    apis: SystemAPIs
  ) => new CalculatorApplication(compositor, manager, apis);
}

export const calculatorConfig = new CalculatorConfig();

export class CalculatorApplication extends Application {
  private currentWindow: Window | null = null;

  config(): ApplicationConfig {
    return calculatorConfig;
  }

  menuEntries(): MenuEntry[] {
    return [{
      displayOptions: { boldText: true },
      name: 'Calculator',
      items: []
    }];
  }

  private createNewWindow(event: ApplicationOpenEvent): Window {
    const width = 300;
    const height = 400;
    const y = 90;
    const x = (window.innerWidth - width) / 2;

    return this.compositor.open({
      x,
      y,
      height,
      width,
      title: `Calculator`,
      application: this,
      args: event.args,
      generator: () => { return View; }
    });
  }

  private focusWindow(): void {
    if (!this.currentWindow) { return; }

    this.compositor.focus(this.currentWindow.id);
  }

  on(event: ApplicationEvent, windowContext?: WindowContext): void {
    this.baseHandler(event, windowContext);

    if (event.kind === 'application-open') {
      if (!this.currentWindow) {
        this.currentWindow = this.createNewWindow(event);
      } else {
        this.focusWindow();
      }
    };

    if (event.kind === 'application-quit') {
      this.currentWindow = null;
    }
  }
}
