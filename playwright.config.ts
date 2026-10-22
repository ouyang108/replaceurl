import { defineConfig } from "@playwright/test";

/** 测试共享同一个扩展配置，按顺序验证用户完整操作链。 */
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 30000,
  expect: { timeout: 8000 },
  use: { trace: "retain-on-failure" },
});
