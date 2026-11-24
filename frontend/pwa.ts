import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import type { Plugin } from "vite";
import { version } from "../package.json";
import app from "./src/config/app.json";

const icons = [
  { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
];

export function buildLabel(production: boolean) {
  if (!production) return version + " (개발)";
  const directory = new URL("./src/", import.meta.url);
  const hash = createHash("sha256").update(version);
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile()).map((entry) => entry.parentPath + "/" + entry.name).sort();
  for (const file of files) hash.update(readFileSync(file));
  for (const path of ["./index.html", "./worker/sw.js", "./worker/offline.html", ...icons.map(({ src }) => "./public" + src)]) {
    hash.update(readFileSync(new URL(path, import.meta.url)));
  }
  hash.update(readFileSync(new URL("../package-lock.json", import.meta.url)));
  return `${version} (${hash.digest("hex").slice(0, 8)})`;
}

export function pwa(): Plugin {
  const worker = readFileSync(new URL("./worker/sw.js", import.meta.url), "utf8");
  const offline = readFileSync(new URL("./worker/offline.html", import.meta.url), "utf8");
  return {
    name: "starter-pwa",
    apply: "build",
    transformIndexHtml() {
      return [
        { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" } },
        { tag: "link", attrs: { rel: "apple-touch-icon", href: "/icons/icon-192.png" } },
      ];
    },
    generateBundle(_options, bundle) {
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: JSON.stringify({
          id: "/" + app.id, name: app.name, short_name: app.name, description: app.description,
          start_url: "/", scope: "/", display: "standalone", lang: "ko",
          theme_color: app.themeColor, background_color: "#fff0db",
          icons,
        }, null, 2),
      });
      const staticFiles = [
        ...Object.keys(bundle).filter((name) => name.startsWith("assets/")).map((name) => "/" + name),
        ...icons.map(({ src }) => src),
      ];
      const prefix = `${app.cachePrefix}:static:`;
      const version = createHash("sha256").update(JSON.stringify([app, staticFiles, worker, offline])).digest("hex").slice(0, 16);
      this.emitFile({ type: "asset", fileName: "offline.html", source: offline });
      this.emitFile({
        type: "asset", fileName: "sw.js",
        source: `const CACHE_PREFIX = ${JSON.stringify(prefix)};\nconst CACHE = ${JSON.stringify(prefix + version)};\nconst STATIC_FILES = ${JSON.stringify(staticFiles)};\n${worker}`,
      });
    },
  };
}
