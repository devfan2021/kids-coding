// pm2 进程配置：deploy.sh 通过 pm2 startOrReload 调用
const path = require("path");

module.exports = {
  apps: [
    {
      name: "kids-coding-exam",
      cwd: path.resolve(__dirname, ".."),
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        BASE_PATH: process.env.BASE_PATH || "/kids-coding",
      },
      out_file: "./logs/pm2-out.log",
      error_file: "./logs/pm2-error.log",
      merge_logs: true,
      time: true,
    },
  ],
};
