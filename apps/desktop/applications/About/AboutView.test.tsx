// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import i18next from "i18next";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import dutch from "@/public/locales/nl/common.json";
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

  async function changeToDutch(): Promise<void> {
    i18next.addResourceBundle('nl', 'common', dutch);
    await act(async () => { await i18next.changeLanguage('nl'); });
  }

  function getWindowTitles(): string[] {
    return desktop.windows().map(window => window.title);
  }

  // The text directly below a heading
  function getIntroduction(heading: string): string | null | undefined {
    return screen.getByRole("heading", { name: heading }).nextElementSibling?.textContent;
  }

  it("navigates between the pages", () => {
    expect(getTitle()).toBe('Joey de Ruiter');

    click('About');
    expect(getTitle()).toBe('Welcome');

    click('Experience');
    expect(getTitle()).toBe('Experience');

    click('Projects');
    expect(getTitle()).toBe('Projects');

    click('About');
    expect(getTitle()).toBe('Welcome');

    click('Home');
    expect(getTitle()).toBe('Joey de Ruiter');
  });

  it.each([
    ['About', 'Welcome'],
    ['Experience', 'Experience'],
    ['Projects', 'Projects']
  ])("opens the %s page from the home page", (name, title) => {
    click(name);

    expect(getTitle()).toBe(title);
  });

  it("starts at the top of a page after navigating", () => {
    click('About');
    // The same element is used for every page, so it would otherwise keep its scroll position
    const content = document.querySelector('[data-subpage-content]') as HTMLElement;
    content.scrollTop = 100;

    click('Experience');
    expect(document.querySelector('[data-subpage-content]')).toBe(content);
    expect(content.scrollTop).toBe(0);
  });

  it("has a page for every project", () => {
    click('Projects');
    const projects = screen.getAllByRole("button", { name: /thumbnail/ }).map(button => button.textContent ?? '');
    expect(projects).not.toHaveLength(0);

    for (const project of projects) {
      fireEvent.click(screen.getByRole("button", { name: (_, element) => element.textContent === project }));

      expect(screen.queryAllByRole("button", { name: /thumbnail/ })).toHaveLength(0);
      expect(getTitle()).toBe(project);

      click('Projects');
    }
  });

  it("shows a different thumbnail for every project", () => {
    click('Projects');
    const thumbnails = screen.getAllByRole("img", { name: /thumbnail/ }).map(image => image.getAttribute("src"));

    for (const thumbnail of thumbnails) { expect(thumbnail).toMatch(/^\/icons\/project-[a-z0-9-]+\.png$/); }
    expect(new Set(thumbnails).size).toBe(thumbnails.length);
  });

  it.each(['About', 'Experience'])("links to the resume on the %s page", (name) => {
    click(name);

    expect(screen.getByRole("heading", { name: "Looking for my resume?" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Click here to download it!" }).getAttribute("href")).toBe('/cv/Joey_de_Ruiter_resume.pdf');
  });

  it("describes every job", () => {
    click('Experience');

    expect(getIntroduction('2023 - Current - Freelance')).toMatch(/^In late 2023 I had the opportunity/);
    expect(getIntroduction('2021 - 2023 - BPI services b.v.')).toMatch(/^When I first joined BPI services/);
    expect(getIntroduction('2020 - 2021 - ING')).toMatch(/^At ING I worked together/);
    expect(getIntroduction('2015 - 2017 - Floro')).toMatch(/^At Floro, I worked/);
  });

  it("opens the contact application", () => {
    click('Contact');

    expect(getWindowTitles()).toEqual(['About', 'Contact']);
    expect(getTitle()).toBe('Joey de Ruiter');
  });

  it("opens the contact application from the navigation of a page", () => {
    click('Projects');
    click('Contact');

    expect(getWindowTitles()).toEqual(['About', 'Contact']);
    expect(getTitle()).toBe('Projects');
  });

  it.each(['About', 'Experience'])("opens the contact application from the text on the %s page", (name) => {
    click(name);
    fireEvent.click(screen.getByRole("link", { name: "contact application" }));

    expect(getWindowTitles()).toEqual(['About', 'Contact']);
  });

  it("doesn't allow the images to be dragged out of the window", () => {
    click('About');

    const draggable = screen.getAllByRole("img").map(image => [image.getAttribute("alt"), image.getAttribute("draggable")]);
    expect(draggable).toEqual([['Printer', 'false'], ['Image of myself', 'false']]);
  });

  it("shows when the photo has been taken", () => {
    click('About');

    expect(screen.getByRole("img", { name: "Image of myself" }).nextElementSibling?.textContent).toBe('Me, March 2024');
  });

  describe("in Dutch", () => {
    beforeEach(changeToDutch);

    it("translates the about page", () => {
      click('Over mij');

      expect(getTitle()).toBe('Welkom');
      expect(screen.getByRole("img", { name: "Image of myself" }).nextElementSibling?.textContent).toBe('Ikzelf, maart 2024');
    });

    it("translates the description of every job", () => {
      click('Ervaring');

      expect(getTitle()).toBe('Ervaring');
      expect(getIntroduction('2023 - Current - Freelance')).toMatch(/^Aan het einde van 2023/);
      expect(getIntroduction('2021 - 2023 - BPI services b.v.')).toMatch(/^Toen ik voor het eerst als stagiair bij BPI kwam/);
      expect(getIntroduction('2020 - 2021 - ING')).toMatch(/^Bij ING werkte ik samen/);
      expect(getIntroduction('2015 - 2017 - Floro')).toMatch(/^Bij Floro werkte ik/);
    });

    it.each(['Over mij', 'Ervaring'])("opens the contact application from the text on the %s page", (name) => {
      click(name);
      fireEvent.click(screen.getByRole("link", { name: "contact applicatie" }));

      expect(getWindowTitles()).toEqual(['About', 'Contact']);
    });
  });
});
