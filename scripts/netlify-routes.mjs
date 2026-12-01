import { writeFile } from "node:fs/promises";
import process from "node:process";
import { URL } from "node:url";

const backend = process.env.NETLIFY_API_ORIGIN?.trim();
const routes = [];

if (process.env.CONTEXT === "production" && !backend) {
  throw new Error("NETLIFY_API_ORIGIN is required for production builds to connect to the Express API.");
}

if (backend) {
  const url = URL.parse(backend);
  if (!url || url.protocol !== "https:" || ![url.origin, url.origin + "/"].includes(backend)) {
    throw new Error("NETLIFY_API_ORIGIN must be an HTTPS origin without a path.");
  }
  routes.push(`/api/* ${url.origin}/api/:splat 200!`);
} else {
  routes.push("/api/* /offline.html 404");
}

routes.push("/.well-known/* /offline.html 404", "/* /index.html 200");
await writeFile(new URL("../frontend/dist/_redirects", import.meta.url), routes.join("\n") + "\n");
