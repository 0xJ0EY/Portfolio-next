import { globSync } from "node:fs";

// Only mutate the views that have a test next to them
const testedViews = globSync("{applications,components}/**/*.test.tsx", { cwd: import.meta.dirname })
  .map(test => test.replace(/\.test\.tsx$/, ".tsx"));

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  testRunner: "vitest",
  mutate: [
    "**/*.ts",
    ...testedViews,
    "!**/*.test.ts",
    "!**/*.d.ts",
    "!test/**",
    "!public/**"
  ],
  // Not needed within the sandbox. The translations are, as these are used by the tests
  ignorePatterns: [".next", ".turbo", "/public/**", "!/public/locales/**"],
  // Mutants that only run while loading a file would each require the full test suite
  ignoreStatic: true,
  cleanTempDir: "always",
  reporters: ["clear-text", "html"],
  // A low score doesn't fail the run, set "break" once there is a baseline to compare against
  thresholds: { high: 80, low: 60, break: null }
};

export default config;
