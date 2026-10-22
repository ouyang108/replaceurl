import { defineConfig } from "@playwright/test";

/** 测试共享同一个扩展配置，按顺序验证用户完整操作链。 */
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 30000,
  expect: { timeout: 8000 },
  use: { trace: "retain-on-failure" },
  // 两种运行模式共用用户操作场景，防止只验证生产包而漏掉开发服务器资源加载。
  projects: [
    { name: "production", metadata: { extensionBuild: ".output/chrome-mv3" } },
    {
      name: "development",
      metadata: { extensionBuild: ".output/e2e-dev/chrome-mv3-dev" },
    },
  ],
  webServer: {
    command: "node scripts/e2e-dev-server.mjs",
    url: "http://127.0.0.1:3188",
    timeout: 60000,
    reuseExistingServer: false,
  },
});
