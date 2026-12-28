// @vitest-environment jsdom
import { screen } from "@testing-library/react";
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
