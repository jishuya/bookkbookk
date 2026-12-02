/* global require, module, __dirname, process */
/* eslint-disable @typescript-eslint/no-require-imports -- PM2 loads ecosystem files as CommonJS. */
const { join } = require("node:path");
const { homedir } = require("node:os");

module.exports = {
  apps: [{
    name: "bookkbookk-backend",
    cwd: join(__dirname, "backend"),
    script: "dist/index.js",
    interpreter: process.execPath,
    node_args: "--env-file-if-exists=../.env",
    autorestart: true,
    restart_delay: 3000,
    env: {
      NODE_ENV: "local",
      API_PORT: "3300",
      APP_ORIGIN: "http://127.0.0.1:5173",
      BOOKKU_MAIL_DIRECTORY: "../.bookku-mail",
    },
  }, {
    name: "bookkbookk-production",
    cwd: join(__dirname, "backend"),
    script: "dist/production.js",
    interpreter: process.execPath,
    node_args: "--env-file-if-exists=../.env",
    autorestart: true,
    restart_delay: 3000,
    env: {
      API_PORT: "5003",
      APP_ORIGIN: "https://bookkbookk.netlify.app",
      BOOKKU_MAIL_DIRECTORY: "",
    },
  }, {
    name: "bookkbookk-tunnel",
    script: "cloudflared",
    interpreter: "none",
    args: ["tunnel", "--config", join(homedir(), ".cloudflared", "bookkbookk.yml"), "--no-autoupdate", "run"],
    autorestart: true,
    restart_delay: 3000,
  }],
};
