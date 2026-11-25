/* global require, module, __dirname, process */
/* eslint-disable @typescript-eslint/no-require-imports -- PM2 loads ecosystem files as CommonJS. */
const { join } = require("node:path");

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
  }],
};
