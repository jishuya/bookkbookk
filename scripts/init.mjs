import process from "node:process";
import console from "node:console";
import { URL } from "node:url";
import { cp, lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values } = parseArgs({ options: {
  copy: { type: "string" },
  id: { type: "string" },
  name: { type: "string" },
  description: { type: "string" },
  color: { type: "string" },
  "web-port": { type: "string" },
  "api-port": { type: "string" },
  "storage-prefix": { type: "string" },
  "cache-prefix": { type: "string" },
  "cookie-name": { type: "string" },
  auth: { type: "string" },
  registration: { type: "string" },
  push: { type: "string" },
  "dry-run": { type: "boolean" },
} });

const configPath = "frontend/src/config/app.json";
const read = (name) => readFile(resolve(root, name), "utf8");
const config = JSON.parse(await read(configPath));
const environment = await read(".env.example");
function envValue(key) {
  return environment.split("\n").find((line) => line.startsWith(key + "="))?.slice(key.length + 1);
}

const next = {
  ...config,
  id: values.id ?? config.id,
  name: values.name?.trim() ?? config.name,
  description: values.description?.trim() ?? config.description,
  themeColor: values.color ?? config.themeColor,
  storagePrefix: values["storage-prefix"] ?? (values.id ? values.id : config.storagePrefix),
  cachePrefix: values["cache-prefix"] ?? (values.id ? values.id : config.cachePrefix),
};
const apiPort = values["api-port"] ?? envValue("API_PORT");
const webPort = values["web-port"] ?? envValue("WEB_PORT");
const cookie = values["cookie-name"] ?? (values.id ? values.id.replaceAll("-", "_") + "_session" : envValue("SESSION_COOKIE_NAME"));
const auth = values.auth ?? envValue("AUTH_ENABLED");
const registration = values.registration ?? envValue("REGISTRATION_ENABLED");
const push = values.push ?? envValue("PUSH_ENABLED");
const port = (value) => /^\d+$/.test(value ?? "") && Number(value) > 0 && Number(value) <= 65535;

if (![next.id, next.storagePrefix, next.cachePrefix].every((value) => /^[a-z][a-z0-9-]{1,49}$/.test(value))) {
  throw new Error("식별자와 접두사는 소문자로 시작하는 2~50자의 소문자, 숫자, 하이픈이어야 합니다.");
}
if (!next.name || next.name.length > 80 || !next.description || next.description.length > 240) {
  throw new Error("앱 이름은 1~80자, 설명은 1~240자여야 합니다.");
}
if (!/^#[0-9a-f]{6}$/i.test(next.themeColor)) throw new Error("색상은 #123abc 형식이어야 합니다.");
if (!port(apiPort) || !port(webPort) || Number(apiPort) === Number(webPort)) throw new Error("서로 다른 유효한 개발 포트를 지정하세요.");
if (!/^[a-z][a-z0-9_-]{1,63}$/.test(cookie ?? "")) throw new Error("세션 쿠키 이름 형식을 확인하세요.");
if (![auth, registration, push].every((flag) => flag === "true" || flag === "false")) throw new Error("기능 플래그에는 true 또는 false를 사용하세요.");

if (push === "true" && auth !== "true") throw new Error("푸시를 켜려면 로그인도 활성화해야 합니다.");

const changes = {
  API_PORT: String(Number(apiPort)),
  WEB_PORT: String(Number(webPort)),
  APP_ORIGIN: `http://127.0.0.1:${Number(webPort)}`,
  SESSION_COOKIE_NAME: cookie,
  AUTH_ENABLED: auth,
  REGISTRATION_ENABLED: registration,
  PUSH_ENABLED: push,
};
const copyDefaults = {
  DATABASE_URL: "postgresql://starter:local-development-only@127.0.0.1:5433/bookkbookk",
  TEST_DATABASE_URL: "postgresql://starter:local-test-only@127.0.0.1:5434/starter_test",
  TRUST_PROXY_HOPS: "0",
  VAPID_SUBJECT: "",
  VAPID_PUBLIC_KEY: "",
  VAPID_PRIVATE_KEY: "",
};
const example = environment.split("\n").map((line) => {
  const key = line.split("=", 1)[0];
  if (Object.hasOwn(changes, key)) return `${key}=${changes[key]}`;
  if (values.copy && Object.hasOwn(copyDefaults, key)) return `${key}=${copyDefaults[key]}`;
  return line;
}).join("\n");
const requestedTarget = values.copy ? resolve(process.cwd(), values.copy) : root;
const target = values.copy ? resolve(await realpath(dirname(requestedTarget)), basename(requestedTarget)) : root;

if (values.copy) {
  const path = relative(root, target);
  if (!path || (!path.startsWith(".." + sep) && path !== "..")) throw new Error("복사 경로는 원본 프로젝트 밖이어야 합니다.");
  await lstat(target).then(
    () => { throw new Error("복사 대상이 이미 존재합니다."); },
    (error) => { if (error.code !== "ENOENT") throw error; },
  );
}
console.log(JSON.stringify({ target, app: next, environment: changes }, null, 2));
if (values["dry-run"]) process.exit(0);

if (values.copy) {
  const sources = [
    ".gitignore", ".nvmrc", "README.md", "AGENTS.md", "compose.yaml", "eslint.config.js",
    "package.json", "package-lock.json", "playwright.config.ts", "tests", "scripts", "backend/package.json", "backend/tsconfig.json",
    "backend/src", "backend/test", "backend/migrations", "frontend/package.json", "frontend/tsconfig.json",
    "frontend/index.html", "frontend/vite.config.ts", "frontend/pwa.ts", "frontend/src", "frontend/public", "frontend/worker",
  ];
  await mkdir(target);
  for (const path of sources) {
    const destination = resolve(target, path);
    await mkdir(dirname(destination), { recursive: true });
    await cp(resolve(root, path), destination, {
      recursive: true,
      filter: async (source) => {
        const name = basename(source);
        return !(await lstat(source)).isSymbolicLink() &&
          (!name.startsWith(".") || [".gitignore", ".nvmrc"].includes(name)) &&
          !["node_modules", "dist", "uploads", "coverage", "data"].includes(name) &&
          !/\.(pem|key|p12|dump|sqlite3?)$/i.test(name);
      },
    });
  }
}
await writeFile(resolve(target, configPath), JSON.stringify(next, null, 2) + "\n");
await writeFile(resolve(target, ".env.example"), example);
console.log("기존 .env는 그대로 유지했습니다. 새 프로젝트의 DB 자격 증명과 비밀키를 별도로 설정하고 아이콘을 교체하세요.");
