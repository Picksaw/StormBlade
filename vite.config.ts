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

/**
 * vite-plugin-singlefile inlines every asset (assetsInlineLimit => true) so
 * the build ships as a single HTML file. The logo-reveal video (~2.8 MB,
 * ~3.9 MB base64) must stay OUT of index.html: with it inlined the document
 * grows 942 kB -> 4.8 MB, and the service worker's install/activate lifecycle
 * (sequential CacheStorage writes of index.html) then wedges deterministically
 * in the e2e suite (checks A3/F2 fail, worker stuck in installing/activating).
 * Emitting the video as a normal content-hashed asset keeps the shell small
 * (the precached shell stays at its baseline 6 entries — verified: the video
 * never lands in a stormblade-* cache), so rotation deletes stay fast. A
 * first-time-offline launch falls through to the menu via the intro's error
 * path; the game itself is unaffected either way. Everything else stays
 * inlined exactly as before.
 */
function keepVideoExternal(): Plugin {
  return {
    name: "stormblade:external-video",
    // Same phase as vite-plugin-singlefile (post) and listed after it, so this
    // assignment wins over its "inline everything" assetsInlineLimit.
    enforce: "post",
    config(config) {
      config.build = config.build ?? {};
      config.build.assetsInlineLimit = (filePath: string) => !filePath.endsWith(".mp4");
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  base: isApp ? "./" : "/StormBlade/",
  plugins: [react(), tailwindcss(), viteSingleFile(), keepVideoExternal(), stampServiceWorker()],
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
