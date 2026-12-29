import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unwrap } from "result";
import { addDebugAppToFileSystem } from "@/apis/FileSystem/FileSystem";
import { createDesktop, TestDesktop } from "@/test/desktop";

// The behaviour that is shared by the applications, the content of the windows is tested next to the views
describe("Applications", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 1024 });

    desktop = createDesktop();
    addDebugAppToFileSystem(desktop.fileSystem);

    // Always started by the operating system
    desktop.manager.open('/Applications/Finder.app');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const multipleWindows = [
    ['About.app', 'About'],
    ['Algorithms.app', 'Algorithm visualizer'],
    ['Debug.app', 'Debug application'],
    ['EditText.app', 'EditText'],
    ['Image.app', 'Image'],
    ['Notes.app', 'Notes'],
    ['Skills.app', 'Skills'],
    ['Terminal.app', 'Terminal']
  ];

  const singleWindow = [
    ['Calculator.app', 'Calculator'],
    ['Contact.app', 'Contact'],
    ['Doom.app', 'Doom']
  ];

  it.each([...multipleWindows, ...singleWindow])("%s opens a window, and quits once it is closed", (appName, title) => {
    desktop.manager.open(`/Applications/${appName} argument`);

    const [window] = desktop.windows();
    expect(window).toMatchObject({ title, args: 'argument', focused: true });

    const { application } = window;
    expect(application.config().appName).toBe(appName);
    expect(application.menuEntries()).toEqual([
      { displayOptions: { boldText: true }, name: application.config().displayName, items: [] }
    ]);

    desktop.compositor.close(window.id);
    expect(desktop.manager.listApplications()).not.toContain(application);
  });

  it.each([
    ['About.app', { x: 160, y: 100, width: 960, height: 668 }],
    ['Algorithms.app', { x: 290, y: 70, width: 700, height: 650 }],
    ['Calculator.app', { x: 490, y: 90, width: 300, height: 400 }],
    ['Contact.app', { x: 256, y: 90, width: 768, height: 600 }],
    ['Doom.app', { x: 200, y: 200, width: 580, height: 398 }],
    ['EditText.app', { x: 180, y: 120, width: 640, height: 520 }],
    ['Image.app', { x: 200, y: 200, width: 400, height: 400 }],
    ['Notes.app', { x: 200, y: 200, width: 400, height: 400 }],
    ['Skills.app', { x: 290, y: 95, width: 700, height: 600 }],
    ['Terminal.app', { x: 150, y: 150, width: 600, height: 450 }]
  ])("%s opens at its own position and size", (appName, bounds) => {
    desktop.manager.open(`/Applications/${appName}`);

    expect(desktop.windows()).toMatchObject([bounds]);
  });

  it.each(multipleWindows)("%s opens another window when it is already running", (appName) => {
    desktop.manager.open(`/Applications/${appName}`);
    desktop.manager.open(`/Applications/${appName}`);

    expect(desktop.windows()).toHaveLength(2);
  });

  it.each(singleWindow)("%s focuses its existing window when it is already running", (appName) => {
    desktop.manager.open(`/Applications/${appName}`);
    desktop.manager.open('/Applications/Notes.app');

    const [window] = desktop.windows();
    expect(window.focused).toBe(false);

    desktop.manager.open(`/Applications/${appName}`);
    expect(desktop.windows()).toHaveLength(2);
    expect(window.focused).toBe(true);
  });

  it("About.app can open the contact application", () => {
    desktop.manager.open('/Applications/About.app');
    desktop.windows()[0].application.on({ kind: 'about-open-contact-event' });

    expect(desktop.windows().map(window => window.title)).toEqual(['About', 'Contact']);
  });

  describe("Finder.app", () => {
    it("doesn't open a window on the first start", () => {
      expect(desktop.manager.listApplications()).toHaveLength(1);
      expect(desktop.windows()).toEqual([]);
    });

    it("opens the given directory, or the home directory by default", () => {
      desktop.manager.open('/Applications/Finder.app');
      desktop.manager.open('/Applications/Finder.app /Applications/');

      expect(desktop.windows()).toMatchObject([
        { title: 'Finder', args: '/Users/joey/' },
        { title: 'Finder', args: '/Applications/' }
      ]);
    });

    it("can open a window from the menu bar", () => {
      const [finder] = desktop.manager.listApplications();
      const [menu] = finder.menuEntries();
      expect(menu).toMatchObject({ displayOptions: { boldText: true }, name: 'Finder' });

      const [item] = menu.items;
      expect(item).toMatchObject({ kind: 'action', value: 'Open window' });

      if (item.kind === 'action') { item.action(); }

      expect(desktop.windows().map(window => window.args)).toEqual(['/Users/joey/']);
    });

    it("keeps running after its last window is closed", () => {
      desktop.manager.open('/Applications/Finder.app');
      desktop.compositor.close(desktop.windows()[0].id);

      expect(desktop.manager.listApplications()).toHaveLength(1);
    });

    function openFile(name: string): void {
      const documents = unwrap(desktop.fileSystem.getDirectory('/Users/joey/Documents/'));
      if (!documents) { throw new Error("The documents directory is missing"); }

      desktop.fileSystem.addTextFile(documents, name, 'content', true);

      const [finder] = desktop.manager.listApplications();
      finder.on({ kind: 'finder-open-file-event', path: `/Users/joey/Documents/${name}.txt` }, { id: 0 });
    }

    it("opens the files that are clicked on", () => {
      openFile('my notes');

      expect(desktop.windows()).toMatchObject([{ title: 'Notes', args: '/Users/joey/Documents/my notes.txt' }]);
    });

    it("only opens files on behalf of one of its windows", () => {
      const [finder] = desktop.manager.listApplications();
      finder.on({ kind: 'finder-open-file-event', path: '/Users/joey/Documents/libraries.txt' });

      expect(desktop.windows()).toEqual([]);
    });

    it("opens files with double quotes in their name", () => {
      openFile('my "notes"');

      expect(desktop.windows()).toMatchObject([{ title: 'Notes', args: '/Users/joey/Documents/my "notes".txt' }]);
    });
  });
});
