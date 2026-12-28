import { defineConfig } from "eslint/config";
import custom from "eslint-config-custom";

// The single ESLint config of this repository. ESLint searches upwards for its config, so this is
// also the one used when linting from within one of the apps or packages.
// The rules themselves are defined in packages/eslint-config-custom.
export default defineConfig([
  custom,
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname }
    }
  }
]);
