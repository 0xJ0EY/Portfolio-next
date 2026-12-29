// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { createDesktop } from "@/test/desktop";
import { openView } from "@/test/view";
import SkillsView from "./SkillsView";

it("shows the skills for every category", () => {
  openView(createDesktop(), '/Applications/Skills.app', SkillsView);

  const categories = screen.getAllByRole("heading").map(heading => heading.textContent);

  expect(categories).toEqual(['Programming languages', 'Frameworks', 'Databases', 'DevOps', 'Tools']);
  expect(screen.getAllByRole("list")).toHaveLength(categories.length);
  expect(screen.getByRole("img", { name: "TypeScript" })).toBeDefined();
});

it("shows a logo for every skill", () => {
  openView(createDesktop(), '/Applications/Skills.app', SkillsView);

  const skills = screen.getAllByRole("listitem");
  const logos = skills.map(skill => {
    // An image without a description doesn't have the "img" role
    const logo = within(skill).getByRole<HTMLImageElement>("img");
    const url = new URL(logo.src);
    expect(logo.getAttribute("draggable")).toBe('false');

    // The images that aren't vectors are loaded through the image optimization of Next.js
    return url.searchParams.get('url') ?? url.pathname;
  });

  for (const logo of logos) { expect(logo).toMatch(/^\/icons\/skills\/[a-z-]+\.(svg|png)$/); }
  expect(new Set(logos).size).toBe(skills.length);
});
