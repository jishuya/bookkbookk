import { loadEnvFile } from "node:process";

try {
  loadEnvFile(new URL("../../.env", import.meta.url));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
process.env.NODE_ENV = "development";
process.env.API_PORT ??= "3000";
process.env.APP_ORIGIN ??= `http://127.0.0.1:${process.env.WEB_PORT ?? "5173"}`;
process.env.BOOKKU_MAIL_DIRECTORY ??= process.env.BOOKKU_SENDMAIL_PATH ? "" : "../.bookku-mail";
await import("./index.js");
