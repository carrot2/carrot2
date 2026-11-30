import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceDir = path.resolve(appDir, "..");

// Configuration of algorithms and branding. Downstream builds can point
// this at a different folder to replace algorithms and branding.
const configPath = path.resolve(
  appDir,
  process.env.CARROT2_CONFIG_PATH || "src/carrot2/config"
);

export default defineConfig({
  // Relative asset URLs, so that the build works under any context path.
  base: "./",

  plugins: [react()],

  // Keep the variable prefix historically used by the build scripts.
  envPrefix: "REACT_APP_",

  resolve: {
    alias: [
      { find: "@carrot2/app", replacement: path.resolve(appDir, "src/carrot2") },
      { find: "@carrot2/config", replacement: configPath }
    ],
    dedupe: ["react", "react-dom"]
  },

  server: {
    port: 3000,
    fs: {
      // The ui and theme packages are consumed in the source form.
      allow: [workspaceDir]
    }
  },

  build: {
    outDir: "build",
    assetsDir: "static",
    sourcemap: true
  },

  test: {
    root: workspaceDir,
    globals: true,
    include: ["app/src/**/*.test.js", "ui/**/*.test.js"]
  }
});
