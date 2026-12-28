import { defineConfig } from "vitest/config";

export default defineConfig({
  // Resolves the "@/*" imports, as configured in tsconfig.json
  resolve: { tsconfigPaths: true }
});
