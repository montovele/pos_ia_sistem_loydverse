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
        PORT: "4174"
      }
    }
  ]
};
