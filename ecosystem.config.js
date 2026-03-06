module.exports = {
  apps: [
    {
      name: "polymarket-bot",
      script: "index.js",
      args: "--mode=live",
      instances: 1,
      exec_mode: "fork",
      watch: false,
      ignore_watch: ["logs/*", "node_modules", ".git", "*.log"],
      max_memory_restart: "500M",
      log_date_format: "YYYY-MM-DD HH:mm:ss Z",
      error_file: "./logs/pm2/error.log", // Chemin local
      out_file: "./logs/pm2/out.log", // Chemin local
      log_file: "./logs/pm2/combined.log", // Chemin local
      merge_logs: true,
      env: {
        NODE_ENV: "production",
        PM2: true,
      },
    },
  ],
};
