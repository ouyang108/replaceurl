import { describe, expect, it } from "vitest";
import { createRuleBundle, parseRuleBundle } from "../src/domain/rule-transfer";
import type { Rule } from "../src/domain/types";

/** 固定规则用来验证传输格式保留实际可执行设置。 */
const regexRule: Rule = {
  id: "source-id",
  name: "百度关键词",
  enabled: true,
  kind: "regex",
  search: "([?&]wd=)[^&#]*",
  replacement: "$1%E6%B5%8B%E8%AF%95",
  scope: "hosts",
  hosts: ["www.baidu.com"],
  flags: "i",
  replaceAll: false,
  pausedReason: "旧浏览器正则超时",
  createdAt: 1,
  updatedAt: 2,
};

describe("规则 JSON 导入导出格式", () => {
  it("往返保留规则设置但排除运行时暂停状态", () => {
    const bundle = createRuleBundle([regexRule], 1234);
    const restored = parseRuleBundle(JSON.parse(JSON.stringify(bundle)));

    expect(bundle).toMatchObject({
      format: "replace-url-rules",
      version: 1,
      exportedAt: "1970-01-01T00:00:01.234Z",
    });
    const { pausedReason: _pausedReason, ...portableRule } = regexRule;
    expect(restored).toEqual([portableRule]);
    expect(restored[0]).not.toHaveProperty("pausedReason");
  });

  it("拒绝未知版本、空规则和任何一条无效规则", () => {
    const valid = createRuleBundle([regexRule], 1);
    expect(() => parseRuleBundle({ ...valid, version: 2 })).toThrow(
      "不支持的规则文件版本",
    );
    expect(() => parseRuleBundle({ ...valid, rules: [] })).toThrow(
      "文件中没有规则",
    );
    expect(() =>
      parseRuleBundle({
        ...valid,
        rules: [regexRule, { ...regexRule, search: "(" }],
      }),
    ).toThrow("第 2 条规则无效");
  });
});
