import { defineConfig } from "vitest/config";

/** 领域测试不加载 WXT 的浏览器入口，避免用模拟扩展掩盖算法错误。 */
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });
