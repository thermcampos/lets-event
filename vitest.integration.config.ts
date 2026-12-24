import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests against a real, migrated Postgres. Kept apart from vitest.config.ts so
// that `test:unit` and `task quality` never need a database.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
