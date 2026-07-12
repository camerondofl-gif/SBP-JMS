import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  clearScreen: false,
  server: {
    // Pin to IPv4 so the Tauri webview (which loads 127.0.0.1) always reaches
    // the dev server. Binding to "localhost" can resolve to IPv6-only (::1),
    // which the webview can't connect to → blank white screen.
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    watch: {
      // Tell Vite to ignore Rust source so it doesn't hot-reload on Cargo changes
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari13",
    minify: command === "build" ? "esbuild" : false,
    sourcemap: command !== "build",
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
      "@types": resolve(__dirname, "src/types"),
      "@shared": resolve(__dirname, "src/shared"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    include: ["tests/frontend/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.{ts,tsx}"],
    },
  },
}));
