import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import app from "./src/config/app.json";
import { buildLabel, pwa } from "./pwa";
import { parseApiPort } from "../backend/src/config";

export default defineConfig(({ command, isPreview, mode }) => {
  const plugins = [
    react(),
    tailwindcss(),
    pwa(),
    {
      name: "app-metadata",
      transformIndexHtml: {
        order: "pre" as const,
        handler(html: string) {
          html = html.replace("{{storagePrefix}}", () => app.storagePrefix);
          const title = app.name.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
          return {
            html: html.replace("<title></title>", () => `<title>${title}</title>`),
            tags: [
              { tag: "meta", attrs: { name: "description", content: app.description.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;") } },
              { tag: "meta", attrs: { name: "theme-color", content: app.themeColor } },
              { tag: "style", children: `:root{--accent-light:${app.themeColor};--accent-dark:${app.darkThemeColor}}` },
            ],
          };
        },
      },
    },
  ];
  if (![app.id, app.storagePrefix, app.cachePrefix].every((value) => /^[a-z][a-z0-9-]{1,49}$/.test(value))) {
    throw new Error("앱 식별자와 저장소·캐시 접두사에는 소문자로 시작하는 2~50자의 소문자, 숫자, 하이픈을 사용하세요.");
  }
  if (![app.themeColor, app.darkThemeColor].every((value) => /^#[0-9a-f]{6}$/i.test(value))) {
    throw new Error("themeColor와 darkThemeColor에는 6자리 HEX 색상을 지정하세요.");
  }

  const define = {
    __STORAGE_PREFIX__: JSON.stringify(app.storagePrefix),
    __BUILD_LABEL__: JSON.stringify(buildLabel(command === "build")),
  };
  if (command !== "serve" || isPreview) {
    return { plugins, define };
  }

  const proxyPort = process.env.API_PORT;
  const envPath = fileURLToPath(new URL("../.env", import.meta.url));
  try {
    loadEnvFile(envPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const apiPort = parseApiPort(proxyPort ?? (mode === "full" ? process.env.API_PORT ?? "3000" : "3300"));
  const port = Number(process.env.WEB_PORT ?? 5173);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || port === apiPort) {
    throw new Error("WEB_PORT는 API_PORT와 다른 1~65535 사이의 정수여야 합니다.");
  }

  return {
    plugins,
    define,
    server: {
      host: "127.0.0.1",
      port,
      strictPort: true,
      proxy: { "/api": { target: `http://127.0.0.1:${apiPort}` } },
    },
  };
});
