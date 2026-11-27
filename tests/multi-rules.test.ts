import { expect, it } from "vitest";
import { applyCommand, emptyConfig, restoreConfig } from "../src/domain/config";
import {
  evaluateRules,
  participatingRules,
} from "../src/domain/rule-selection";
import { newRule } from "../src/domain/rules";

/** 不同站点和相同站点混合，证明优先级来自规则列表而非勾选顺序。 */
function fixture() {
  return restoreConfig({
    ...emptyConfig(),
    rules: [
      {
        ...newRule("a.test"),
        id: "a",
        name: "A",
        search: "old",
        replacement: "first",
      },
      {
        ...newRule("b.test"),
        id: "b",
        name: "B",
        search: "old",
        replacement: "second",
      },
      {
        ...newRule("a.test"),
        id: "c",
        name: "C",
        search: "old",
        replacement: "third",
      },
    ],
    selectedRuleId: "b",
  });
}

it("旧配置恢复为单条且保留历史选择", () => {
  const { executionMode, selectedRuleIds, ...legacy } = fixture();
  const restored = restoreConfig(legacy);
  expect(restored.executionMode).toBe("single");
  expect(restored.selectedRuleIds).toEqual(["b"]);
  expect(participatingRules(restored).map((r) => r.id)).toEqual(["b"]);
});

it("全部模式按站点匹配且同站点只返回列表第一条有效替换", async () => {
  const config = applyCommand(fixture(), {
    type: "set-execution-mode",
    mode: "all",
  });
  expect(
    (await evaluateRules(config, "https://a.test/old")).result.target,
  ).toBe("https://a.test/first");
  expect(
    (await evaluateRules(config, "https://b.test/old")).result.target,
  ).toBe("https://b.test/second");
});

it("多选顺序不改变优先级，重排改变优先级，空选择不回退", async () => {
  let config = applyCommand(fixture(), {
    type: "set-execution-mode",
    mode: "multiple",
  });
  config = applyCommand(config, { type: "select-rules", ids: ["c", "a"] });
  expect((await evaluateRules(config, "https://a.test/old")).rule?.id).toBe(
    "a",
  );
  config = applyCommand(config, { type: "move-rule", id: "c", direction: -1 });
  config = applyCommand(config, { type: "move-rule", id: "c", direction: -1 });
  expect((await evaluateRules(config, "https://a.test/old")).rule?.id).toBe(
    "c",
  );
  config = applyCommand(config, { type: "select-rules", ids: [] });
  expect(participatingRules(restoreConfig(config))).toEqual([]);
});

it("关闭、暂停、无变化和非法目标不会挡住后面的有效规则", async () => {
  const base = fixture();
  for (const patch of [
    { enabled: false },
    { pausedReason: "超时" },
    { replacement: "old" },
    { kind: "regex" as const, search: "^.*$", replacement: "javascript:bad" },
  ]) {
    const config = restoreConfig({
      ...base,
      executionMode: "all",
      rules: [{ ...base.rules[0], ...patch }, base.rules[2]],
    });
    expect((await evaluateRules(config, "https://a.test/old")).rule?.id).toBe(
      "c",
    );
  }
});

it("超时被收集且继续匹配后续规则，取消后不再计算", async () => {
  const config = restoreConfig({ ...fixture(), executionMode: "all" });
  config.rules[0]!.kind = "regex";
  const evaluated = await evaluateRules(
    config,
    "https://a.test/old",
    async () => {
      throw new Error("正则处理超时（100ms）");
    },
  );
  expect(evaluated.rule?.id).toBe("c");
  expect(evaluated.timeouts.map((item) => item.id)).toEqual(["a"]);
  expect(
    (await evaluateRules(config, "https://a.test/old", undefined, () => false))
      .cancelled,
  ).toBe(true);
});

it("删除清理多选 ID，新增和导入不自动加入多选，全部模式自动包含新项", () => {
  let config = applyCommand(fixture(), {
    type: "select-rules",
    ids: ["a", "b"],
  });
  config = applyCommand(config, { type: "delete-rule", id: "a" });
  expect(config.selectedRuleIds).toEqual(["b"]);
  expect(() =>
    applyCommand(config, { type: "select-rules", ids: ["missing"] }),
  ).toThrow();
  const added = { ...config.rules[0]!, id: "new", name: "新增" };
  config = applyCommand(config, { type: "save-rule", rule: added });
  config = applyCommand(config, { type: "import-rules", rules: [added] });
  config = applyCommand(config, {
    type: "set-execution-mode",
    mode: "multiple",
  });
  expect(participatingRules(config).map((rule) => rule.id)).toEqual(["b"]);
  config = applyCommand(config, { type: "set-execution-mode", mode: "all" });
  expect(participatingRules(config)).toHaveLength(4);
  expect(config.selectedRuleIds).toEqual(["b"]);
});
