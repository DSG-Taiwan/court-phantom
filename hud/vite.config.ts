import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/**
 * injectSWManifest — Vite plugin.
 *
 * After the bundle is written to disk, reads the emitted asset filenames and
 * rewrites dist/sw.js, replacing the __PRECACHE_URLS__ placeholder with a
 * JSON array of every same-origin asset the build produced, plus ./index.html.
 *
 * This means the service worker always precaches exactly the files this build
 * emitted — including the hashed JS and CSS bundles — without hardcoding paths
 * or pulling in workbox.
 *
 * The SW is excluded from its own precache list to avoid a self-update loop.
 */
function injectSWManifest(): Plugin {
  return {
    name: "inject-sw-manifest",
    // writeBundle runs after all files have been written to outDir.
    writeBundle(options, bundle) {
      const outDir = options.dir ?? "dist";

      // Collect JS and CSS bundles only — exclude sw.js, source maps,
      // and any code-split chunks that aren't the main entry.
      const assets: string[] = ["./index.html"];
      for (const fileName of Object.keys(bundle)) {
        if (
          fileName !== "sw.js" &&
          fileName !== "index.html" &&
          (fileName.endsWith(".js") || fileName.endsWith(".css"))
        ) {
          assets.push(`./${fileName}`);
        }
      }

      const swPath = path.join(outDir, "sw.js");
      if (!fs.existsSync(swPath)) {
        // Treat a missing sw.js as a build error so the gap is never silent.
        throw new Error(
          `[inject-sw-manifest] dist/sw.js not found in ${outDir} — ` +
          "check that public/sw.js exists and vite.config base is correct."
        );
      }

      const original = fs.readFileSync(swPath, "utf-8");
      const injected = original.replace(
        "__PRECACHE_URLS__",
        JSON.stringify(assets)
      );

      if (injected === original) {
        // Placeholder not found — warn so it's visible in the build log.
        process.stderr.write(
          "[inject-sw-manifest] Warning: __PRECACHE_URLS__ placeholder not found in dist/sw.js\n"
        );
        return;
      }

      fs.writeFileSync(swPath, injected, "utf-8");
      process.stdout.write(
        `[inject-sw-manifest] Injected ${assets.length} URLs into dist/sw.js\n`
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), injectSWManifest()],
  base: "./",
});
