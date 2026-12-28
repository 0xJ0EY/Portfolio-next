import { cleanup, render } from "@testing-library/react";
import i18next from "i18next";
import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll } from "vitest";
import type { Window, WindowApplication } from "@/components/WindowManagement/WindowCompositor";
import nextConfig from "@/next.config";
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

// Next.js only provides its config to next/image while building, without it the images are validated against the defaults.
// There is no public way to do this with Vitest, so these internal imports might have to be updated when upgrading Next.js
const imageConfig = { ...imageConfigDefault, ...nextConfig.images };

// Opens a path within the operating system, and renders the view of the window that has been opened
export function openView(desktop: TestDesktop, path: string, View: WindowApplication): Window {
  const existing = desktop.windows();
  const result = desktop.manager.open(path);
  if (!result.ok) { throw result.value; }

  const window = desktop.windows().find(window => !existing.includes(window));
  if (!window) { throw new Error(`No window has been opened for ${path}`); }

  render(
    <ImageConfigContext value={imageConfig}>
      <View application={window.application} args={window.args} windowContext={{ id: window.id }} />
    </ImageConfigContext>
  );

  return window;
}
