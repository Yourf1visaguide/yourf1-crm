import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Unit tests for pure logic (security checks, parsing, phone rules, message building).
// Run: npm test
export default defineConfig({
  resolve: {
    alias: {
      "@": root("./"),
      // "server-only" throws outside Next's server build; in tests it is a no-op.
      "server-only": root("./test/stubs/server-only.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next", "prisma/generated"],
  },
});
