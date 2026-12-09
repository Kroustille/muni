import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Run the suite far east of UTC unless TZ is set explicitly (e.g. `TZ=UTC yarn test`), so
// code that leaks the host zone into calendar days (PostgreSQL `date` read back as a local
// Date, then `toISOString()`) fails here instead of passing on UTC CI runners.
process.env.TZ ||= "Pacific/Auckland";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    setupFiles: ["tests/helpers/setup.ts"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      include: ["src/domain/**", "src/application/**", "src/adapters/**", "src/i18n/**"],
      exclude: [
        "src/app/**",
        "src/components/**",
        "src/composition/**",
        // Client I/O adapters: covered by use-case unit tests (fake ports) and Playwright e2e.
        "src/adapters/browser/**",
        "src/adapters/http/**",
        "src/adapters/indexeddb/**",
        "src/adapters/postgres/db.ts",
        "**/*.d.ts",
        "src/adapters/postgres/db-types.ts",
      ],
      reporter: ["text", "lcov"],
      // Baseline re-measured after 013 plants-garden (2026-10-28); 80% lines remains a spec goal.
      thresholds: {
        lines: 70,
        functions: 72,
        branches: 59,
        statements: 67,
      },
    },
  },
});
