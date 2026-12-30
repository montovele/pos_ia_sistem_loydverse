module.exports = {
  apps: [
    {
      name: "lloydverse-pos",
      cwd: __dirname,
      script: "./node_modules/tsx/dist/cli.mjs",
      args: "server/index.ts",
      interpreter: "node",
      exec_mode: "fork",
      instances: 1,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: "production",
        PORT: "4081",
        POS_ALLOW_SQLITE_PRODUCTION: "true",
        POS_COOKIE_SECURE: "true",
        POS_CORS_ORIGINS: "https://posdinamic.ssaxxon.com",
        FRONTEND_URL: "https://posdinamic.ssaxxon.com"
      }
    }
  ]
};
