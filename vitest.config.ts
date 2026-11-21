import { defineConfig } from "vitest/config";

// At most two workers: the tests run an in-process database each, and a laptop should stay usable.
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    pool: "forks",
    poolOptions: { forks: { maxForks: 2, minForks: 1 } },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
