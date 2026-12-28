import { cleanup, render } from "@testing-library/react";
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll } from "vitest";
import type { Window, WindowApplication } from "@/components/WindowManagement/WindowCompositor";
import common from "@/public/locales/en/common.json";
import { TestDesktop } from "./desktop";

// Uses the actual translations, so the tests can look for the text that is visible to the user
beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en',
    defaultNS: 'common',
    resources: { en: { common } }
  });
});

afterEach(cleanup);

// Opens a path within the operating system, and renders the view of the window that has been opened
export function openView(desktop: TestDesktop, path: string, View: WindowApplication): Window {
  const existing = desktop.windows();
  const result = desktop.manager.open(path);
  if (!result.ok) { throw result.value; }

  const window = desktop.windows().find(window => !existing.includes(window));
  if (!window) { throw new Error(`No window has been opened for ${path}`); }

  render(<View application={window.application} args={window.args} windowContext={{ id: window.id }} />);

  return window;
}
