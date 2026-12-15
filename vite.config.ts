import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// APP_TARGET=app  -> packaged build (Capacitor APK / Electron EXE): relative paths
// (default)       -> GitHub Pages build served from /StormBlade/
const isApp = process.env.APP_TARGET === "app";

/**
 * Emit a build-stamped service worker: `src/sw.js` is a template whose
 * __SW_VERSION__ placeholder is replaced with a content hash of the final
 * index.html. Every release therefore gets a new cache name, the old caches
 * are dropped on activate, and returning players pick up the new build
 * without a hard refresh.
 */
function stampServiceWorker(): Plugin {
  return {
    name: "stormblade:stamp-sw",
    apply: "build",
    closeBundle() {
      const outDir = isApp ? "dist-app" : "dist";
      const template = readFileSync(path.resolve(__dirname, "src", "sw.js"), "utf-8");
      let version = "unknown";
      try {
        const html = readFileSync(path.resolve(__dirname, outDir, "index.html"));
        version = createHash("sha256").update(html).digest("hex").slice(0, 12);
      } catch {
        /* index.html missing — fall back to a constant version */
      }
      writeFileSync(
        path.resolve(__dirname, outDir, "sw.js"),
        template.replace(/__SW_VERSION__/g, version),
      );
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: isApp ? "./" : "/StormBlade/",
  plugins: [react(), tailwindcss(), viteSingleFile(), stampServiceWorker()],
  build: {
    outDir: isApp ? "dist-app" : "dist",
    emptyOutDir: true,
  },
  // sandbox preview proxies arrive on an ephemeral *.e2b.app host
  preview: {
    allowedHosts: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
