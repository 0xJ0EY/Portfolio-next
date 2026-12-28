// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import i18next from "i18next";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDesktop, TestDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import AboutView from "./AboutView";

describe("AboutView", () => {
  let desktop: TestDesktop;

  beforeEach(() => {
    desktop = createDesktop();
    openView(desktop, '/Applications/About.app', AboutView);
  });

  afterEach(async () => {
    await act(async () => { await i18next.changeLanguage('en'); });
  });

  function click(name: string): void {
    fireEvent.click(screen.getByRole("button", { name }));
  }

  function getTitle(): string | null {
    return screen.getByRole("heading", { level: 1 }).textContent;
  }

  it("navigates between the pages", () => {
    expect(getTitle()).toBe('Joey de Ruiter');

    click('About');
    expect(getTitle()).toBe('Welcome');

    click('Experience');
    expect(getTitle()).toBe('Experience');

    click('Projects');
    expect(getTitle()).toBe('Projects');

    click('Home');
    expect(getTitle()).toBe('Joey de Ruiter');
  });

  it("has a page for every project", () => {
    click('Projects');
    const projects = screen.getAllByRole("button", { name: /thumbnail/ }).map(button => button.textContent ?? '');
    expect(projects).not.toHaveLength(0);

    for (const project of projects) {
      fireEvent.click(screen.getByRole("button", { name: (_, element) => element.textContent === project }));

      expect(screen.queryAllByRole("button", { name: /thumbnail/ })).toHaveLength(0);
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);

      click('Projects');
    }
  });

  it("opens the contact application", () => {
    click('Contact');

    expect(desktop.windows().map(window => window.title)).toEqual(['About', 'Contact']);
    expect(getTitle()).toBe('Joey de Ruiter');
  });

  it("opens the contact application from the text", () => {
    click('About');
    fireEvent.click(screen.getByRole("link", { name: "contact application" }));

    expect(desktop.windows().map(window => window.title)).toEqual(['About', 'Contact']);
  });

  it("has a Dutch translation", async () => {
    click('About');
    await act(async () => { await i18next.changeLanguage('nl'); });

    expect(getTitle()).toBe('Welkom');
  });
});
