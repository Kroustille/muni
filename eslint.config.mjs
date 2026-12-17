import nextConfig from "eslint-config-next";

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "dist/**",
      "next-env.d.ts",
      "public/sw.js",
      // Agents' git worktrees (full repo copies) and Playwright output: local only, gitignored.
      ".claude/worktrees/**",
      "test-results/**",
      "playwright-report/**",
      "blob-report/**",
      // Type declarations of the .mjs tooling scripts (tsc checks them; the JS parser cannot).
      "scripts/**/*.d.mts",
    ],
  },
  ...nextConfig,
  {
    rules: {
      // Next 16 / react-hooks v7: too strict for existing data-fetch-on-mount patterns (006).
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
    },
  },
];

export default eslintConfig;
