import { beforeEach, describe, expect, it, vi } from "vitest";

/** 只替代外部存储介质，提交队列、校验及恢复逻辑仍使用真实实现。 */
const storage = vi.hoisted(() => ({
  values: {} as Record<string, unknown>,
  failNext: false,
}));
vi.mock("wxt/browser", () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => ({
          [key]: structuredClone(storage.values[key]),
        }),
        set: async (values: Record<string, unknown>) => {
          if (storage.failNext) {
            storage.failNext = false;
            throw new Error("模拟磁盘写入失败");
          }
          storage.values = { ...storage.values, ...structuredClone(values) };
        },
      },
    },
  },
}));

import {
  initializeConfig,
  mutateConfig,
  readConfig,
} from "../src/platform/config-store";
import { newRule } from "../src/domain/rules";

beforeEach(() => {
  storage.values = {};
  storage.failNext = false;
});

describe("本地持久化提交边界", () => {
  it("多选并发勾选不丢项，模式持久化，写入失败保留原选择", async () => {
    await initializeConfig();
    const rule = {
      ...newRule("example.com"),
      name: "持久化测试",
      search: "old",
      replacement: "new",
    };
    await mutateConfig({ type: "save-rule", rule: { ...rule, id: "a" } });
    await mutateConfig({ type: "save-rule", rule: { ...rule, id: "b" } });
    await Promise.all([
      mutateConfig({ type: "set-execution-mode", mode: "multiple" }),
      mutateConfig({ type: "set-rule-participation", id: "a", selected: true }),
      mutateConfig({ type: "set-rule-participation", id: "b", selected: true }),
    ]);
    // 重新初始化模拟后台恢复；数据必须来自已落盘快照。
    const saved = await initializeConfig();
    expect(saved.executionMode).toBe("multiple");
    expect(saved.selectedRuleIds).toEqual(["a", "b"]);
    storage.failNext = true;
    await expect(
      mutateConfig({ type: "select-rules", ids: [] }),
    ).rejects.toThrow("写入失败");
    expect((await readConfig()).selectedRuleIds).toEqual(["a", "b"]);
    await mutateConfig({ type: "select-rules", ids: [] });
    expect((await initializeConfig()).selectedRuleIds).toEqual([]);
  });

  it("写入失败仍保留原选择，之后的操作不会被失败队列阻塞", async () => {
    await initializeConfig();
    const first = {
      ...newRule("example.com"),
      name: "第一项",
      search: "aaa",
      replacement: "bbb",
    };
    const second = { ...first, id: "second", name: "第二项" };
    await mutateConfig({ type: "save-rule", rule: first });
    await mutateConfig({ type: "save-rule", rule: second });
    storage.failNext = true;
    await expect(
      mutateConfig({ type: "select-rule", id: "second" }),
    ).rejects.toThrow("写入失败");
    expect((await readConfig()).selectedRuleId).toBe(first.id);
    await mutateConfig({ type: "select-rule", id: "second" });
    expect((await readConfig()).selectedRuleId).toBe("second");
  });
  it("并发提交基于最新快照，两条规则和最终选择都能保留", async () => {
    await initializeConfig();
    const first = {
      ...newRule("example.com"),
      id: "first",
      name: "第一项",
      search: "aaa",
      replacement: "bbb",
    };
    await Promise.all([
      mutateConfig({ type: "save-rule", rule: first }),
      mutateConfig({ type: "save-rule", rule: { ...first, id: "second" } }),
      mutateConfig({ type: "select-rule", id: "second" }),
    ]);
    const saved = await readConfig();
    expect(saved.rules.map((rule) => rule.id)).toEqual(["first", "second"]);
    expect(saved.selectedRuleId).toBe("second");
    expect(saved.revision).toBe(3);
  });
  it("旧正则超时不能暂停用户已经修改的规则", async () => {
    await initializeConfig();
    const first = {
      ...newRule("example.com"),
      name: "第一项",
      search: "aaa",
      replacement: "bbb",
    };
    const original = await mutateConfig({ type: "save-rule", rule: first });
    await mutateConfig({
      type: "save-rule",
      rule: { ...first, replacement: "ccc" },
    });
    await mutateConfig(
      { type: "pause-rule", id: first.id, reason: "旧任务超时" },
      original.revision,
    );
    expect((await readConfig()).rules[0]?.pausedReason).toBeUndefined();
  });

  it("导入规则与原规则一起持久化并保留当前选择", async () => {
    await initializeConfig();
    const first = {
      ...newRule("example.com"),
      id: "first",
      name: "现有规则",
      search: "aaa",
      replacement: "bbb",
    };
    await mutateConfig({ type: "save-rule", rule: first });
    const saved = await mutateConfig({
      type: "import-rules",
      rules: [
        {
          ...first,
          id: "foreign-id",
          name: "导入规则",
          search: "xyz",
        },
      ],
    });

    expect(saved.rules.map((rule) => rule.name)).toEqual([
      "现有规则",
      "导入规则",
    ]);
    expect(saved.rules[1]?.id).not.toBe("foreign-id");
    expect((await readConfig()).rules).toEqual(saved.rules);
    expect(saved.selectedRuleId).toBe("first");
  });

  it("导入中存在一条无效规则时不写入任何规则", async () => {
    await initializeConfig();
    const first = {
      ...newRule("example.com"),
      id: "first",
      name: "现有规则",
      search: "aaa",
      replacement: "bbb",
    };
    await mutateConfig({ type: "save-rule", rule: first });
    const before = await readConfig();

    await expect(
      mutateConfig({
        type: "import-rules",
        rules: [
          { ...first, id: "valid", name: "有效规则" },
          {
            ...first,
            id: "invalid",
            name: "无效正则",
            kind: "regex",
            search: "(",
          },
        ],
      }),
    ).rejects.toThrow("第 2 条导入规则无效");
    expect(await readConfig()).toEqual(before);
  });
});
