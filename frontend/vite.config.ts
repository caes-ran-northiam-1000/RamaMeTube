/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 7000,
    proxy: {
      // In development the API runs on :8000 without the /api prefix.
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/files": { target: "http://localhost:8000", changeOrigin: true },
    },
  },
  build: { target: "es2020", sourcemap: false },
  test: {
    environment: "jsdom",
    setupFiles: "./src/tests/setup.ts",
  },
});
