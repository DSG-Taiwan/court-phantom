import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Node environment — fake-indexeddb wires into globalThis.indexedDB.
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
