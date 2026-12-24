import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests against a real, migrated Postgres. Kept apart from vitest.config.ts so
// that `test:unit` and `task quality` never need a database.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    // Unit tests mock the data layer, so these are what cover it.
    coverage: {
      provider: "v8",
      reporter: ["text"],
      reportsDirectory: "./coverage/integration",
      include: ["src/lib/data/**"],
      thresholds: { statements: 100, branches: 100, functions: 100 },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
