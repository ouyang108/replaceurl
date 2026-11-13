import { describe, expect, it } from "vitest";
import { applyCommand, emptyConfig, restoreConfig } from "../src/domain/config";
import { evaluateRule, validateRule } from "../src/domain/rules";
import { checkGuard } from "../src/domain/guard";
import type { Rule } from "../src/domain/types";

/** 固定输入便于独立计算期望地址，不复用被测逻辑构造断言。 */
const rule = (changes: Partial<Rule> = {}): Rule => ({
  id: "first",
  name: "第一项",
  enabled: true,
  kind: "text",
  search: "aaa",
  replacement: "bbb",
  scope: "hosts",
  hosts: ["example.com"],
  flags: "",
  replaceAll: false,
  createdAt: 1,
  updatedAt: 1,
  ...changes,
});

describe("仅使用当前规则的地址处理", () => {
  it("普通文本保留替换模板字面含义", async () => {
    expect(
      await evaluateRule(
        rule({ replacement: "$1" }),
        "https://example.com/aaa/aaa",
      ),
    ).toMatchObject({
      status: "matched",
      target: "https://example.com/$1/aaa",
    });
  });
  it("全部替换非重叠匹配", async () => {
    expect(
      await evaluateRule(
        rule({ replaceAll: true }),
        "https://example.com/aaa/aaa",
      ),
    ).toMatchObject({ target: "https://example.com/bbb/bbb" });
  });
  it("域名替换保留端口路径参数片段", async () => {
    expect(
      await evaluateRule(
        rule({
          kind: "hostname",
          search: "example.com",
          replacement: "new.example.com",
        }),
        "https://example.com:8443/a?q=1#x",
      ),
    ).toMatchObject({ target: "https://new.example.com:8443/a?q=1#x" });
  });
  it.each(["https://example.com.evil.test/aaa", "https://sub.example.com/aaa"])(
    "精确范围不误匹配 %s",
    async (url) => {
      expect((await evaluateRule(rule(), url)).status).toBe("no-match");
    },
  );
  it("通配子域范围不隐式覆盖根域", async () => {
    expect(
      (
        await evaluateRule(
          rule({ hosts: ["*.example.com"] }),
          "https://example.com/aaa",
        )
      ).status,
    ).toBe("no-match");
    expect(
      (
        await evaluateRule(
          rule({ hosts: ["*.example.com"] }),
          "https://sub.example.com/aaa",
        )
      ).status,
    ).toBe("matched");
  });
  it("地址前缀原样拼接剩余内容", async () => {
    expect(
      await evaluateRule(
        rule({
          kind: "prefix",
          search: "https://example.com/old/",
          replacement: "https://example.com/v2/",
        }),
        "https://example.com/old/docs?q=1",
      ),
    ).toMatchObject({ target: "https://example.com/v2/docs?q=1" });
  });
  it("正则支持编号与命名捕获组", async () => {
    const result = await evaluateRule(
      rule({
        kind: "regex",
        search: "^https://example\\.com/(?<name>article)/(\\d+)$",
        replacement: "https://example.com/$<name>/$2/edit",
      }),
      "https://example.com/article/123",
    );
    expect(result).toMatchObject({
      status: "matched",
      target: "https://example.com/article/123/edit",
      captures: { "1": "article", "2": "123", name: "article" },
    });
  });
  it("拒绝非法正则和不支持的标志", () => {
    expect(validateRule(rule({ kind: "regex", search: "(" }))).not.toEqual([]);
    expect(validateRule(rule({ kind: "regex", flags: "ii" }))).not.toEqual([]);
    expect(validateRule(rule({ kind: "regex", flags: "m" }))).not.toEqual([]);
  });
  it("拒绝特殊协议及带凭据目标", async () => {
    for (const replacement of [
      "javascript:alert(1)",
      "https://user:pass@example.com/",
    ]) {
      expect(
        (
          await evaluateRule(
            rule({ kind: "regex", search: "^.*$", replacement }),
            "https://example.com/aaa",
          )
        ).status,
      ).toBe("invalid");
    }
  });
  it("规范化相等时不重复导航", async () => {
    expect(
      (
        await evaluateRule(
          rule({
            kind: "prefix",
            search: "https://example.com/",
            replacement: "https://EXAMPLE.com:443/",
          }),
          "https://example.com/aaa",
        )
      ).status,
    ).toBe("unchanged");
  });
  it("关闭规则不执行，特殊页面不执行", async () => {
    expect(
      (await evaluateRule(rule({ enabled: false }), "https://example.com/aaa"))
        .status,
    ).toBe("no-match");
    expect(
      (await evaluateRule(rule({ scope: "all" }), "chrome://settings/")).status,
    ).toBe("invalid");
  });
});

describe("多规则保存及选中项持久化语义", () => {
  it("首次默认第一项，新增第二项不抢占选择", () => {
    const first = applyCommand(emptyConfig(), {
      type: "save-rule",
      rule: rule(),
    });
    const second = applyCommand(first, {
      type: "save-rule",
      rule: rule({ id: "second", search: "11", replacement: "222" }),
    });
    expect(second.rules).toHaveLength(2);
    expect(second.selectedRuleId).toBe("first");
  });
  it("恢复历史选择，重排重命名不改变稳定 ID", () => {
    let config = applyCommand(emptyConfig(), {
      type: "save-rule",
      rule: rule(),
    });
    config = applyCommand(config, {
      type: "save-rule",
      rule: rule({ id: "second" }),
    });
    config = applyCommand(config, { type: "select-rule", id: "second" });
    config = applyCommand(config, {
      type: "move-rule",
      id: "second",
      direction: -1,
    });
    config = applyCommand(config, {
      type: "save-rule",
      rule: rule({ id: "second", name: "已重命名" }),
    });
    expect(
      restoreConfig(JSON.parse(JSON.stringify(config))).selectedRuleId,
    ).toBe("second");
    expect(
      applyCommand(config, {
        type: "toggle-rule",
        id: "second",
        enabled: false,
      }).selectedRuleId,
    ).toBe("second");
  });
  it("删选中项及失效历史 ID 回退第一项，删空清除选择", () => {
    let config = applyCommand(emptyConfig(), {
      type: "save-rule",
      rule: rule(),
    });
    config = applyCommand(config, {
      type: "save-rule",
      rule: rule({ id: "second" }),
    });
    expect(
      restoreConfig({ ...config, selectedRuleId: "missing" }).selectedRuleId,
    ).toBe("first");
    config = applyCommand(config, { type: "delete-rule", id: "first" });
    expect(config.selectedRuleId).toBe("second");
    expect(
      applyCommand(config, { type: "delete-rule", id: "second" })
        .selectedRuleId,
    ).toBeNull();
  });
  it("保存非法规则和选择不存在的项不能破坏原配置", () => {
    const config = applyCommand(emptyConfig(), {
      type: "save-rule",
      rule: rule(),
    });
    expect(() =>
      applyCommand(config, { type: "select-rule", id: "missing" }),
    ).toThrow();
    expect(() =>
      applyCommand(config, { type: "save-rule", rule: rule({ search: "" }) }),
    ).toThrow();
    expect(config.rules[0]?.search).toBe("aaa");
  });

  it("导入规则时追加到现有列表、重新分配 ID 并保留当前选择", () => {
    const current = applyCommand(emptyConfig(), {
      type: "save-rule",
      rule: rule(),
    });
    const imported = applyCommand(current, {
      type: "import-rules",
      rules: [rule({ id: "first", name: "导入规则", search: "xyz" })],
    });

    expect(imported.rules).toHaveLength(2);
    expect(imported.rules[1]).toMatchObject({
      name: "导入规则",
      search: "xyz",
      enabled: true,
    });
    expect(imported.rules[1]?.id).not.toBe("first");
    expect(imported.selectedRuleId).toBe("first");
  });

  it("导入超过 100 条上限时整批失败且原配置不变", () => {
    const current = {
      ...emptyConfig(),
      rules: Array.from({ length: 100 }, (_, index) =>
        rule({ id: `rule-${index}`, name: `规则${index}` }),
      ),
      selectedRuleId: "rule-0",
    };

    expect(() =>
      applyCommand(current, {
        type: "import-rules",
        rules: [rule({ id: "imported" })],
      }),
    ).toThrow("最多保存 100 条规则");
    expect(current.rules).toHaveLength(100);
  });
});

describe("标签页跳转保护", () => {
  it("在重复目标导航之前阻止循环", () => {
    const first = checkGuard(
      undefined,
      "https://a.test/",
      "https://b.test/",
      1000,
    );
    expect(first.blocked).toBe(false);
    expect(
      checkGuard(first.state, "https://b.test/", "https://a.test/", 1100)
        .blocked,
    ).toBe(true);
  });
  it("10 秒内第四次导航被阻止，等待不能解除保护", () => {
    let state;
    for (let i = 0; i < 3; i++)
      state = checkGuard(
        state,
        `https://a.test/${i}`,
        `https://a.test/${i + 1}`,
        1000 + i,
      ).state;
    const fourth = checkGuard(
      state,
      "https://a.test/3",
      "https://a.test/4",
      1004,
    );
    expect(fourth.blocked).toBe(true);
    expect(
      checkGuard(fourth.state, "https://a.test/4", "https://a.test/5", 20000)
        .blocked,
    ).toBe(true);
  });
  it("没有触发保护的旧窗口可以自然结束", () => {
    const first = checkGuard(
      undefined,
      "https://a.test/",
      "https://b.test/",
      1,
    );
    expect(
      checkGuard(first.state, "https://b.test/", "https://a.test/", 11002)
        .blocked,
    ).toBe(false);
  });
});
