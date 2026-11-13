import { validateRule } from "./rules";
import type { Rule } from "./types";

/** 规则文件的固定标识；避免把任意 JSON 误当成插件配置覆盖写入。 */
export const RULE_BUNDLE_FORMAT = "replace-url-rules";

/**
 * 可跨浏览器迁移的规则文件。
 * @property format 固定的文件用途标识
 * @property version 文件结构版本
 * @property exportedAt 文件生成时间
 * @property rules 用户选择导出的规则，不包含会话和站点授权
 */
export interface RuleBundle {
  /** 固定的文件用途标识 */
  format: typeof RULE_BUNDLE_FORMAT;
  /** 文件结构版本 */
  version: 1;
  /** 文件生成时间 */
  exportedAt: string;
  /** 用户选择导出的规则 */
  rules: Omit<Rule, "pausedReason">[];
}

/**
 * 创建可保存为 JSON 的规则包。
 * @param rules 需要导出的规则子集
 * @param now 当前时间，允许调用方在测试中固定
 * @returns 不含浏览器权限和运行状态的可移植数据
 */
export function createRuleBundle(rules: Rule[], now = Date.now()): RuleBundle {
  if (!rules.length) throw new Error("请至少选择一条规则后导出。");
  return {
    format: RULE_BUNDLE_FORMAT,
    version: 1,
    exportedAt: new Date(now).toISOString(),
    rules: rules.map(({ pausedReason: _pausedReason, ...rule }) => rule),
  };
}

/**
 * 验证未知 JSON 数据并转换为规则列表；不执行规则，也不修改现有状态。
 * @param value JSON.parse 产生的任意数据
 * @returns 完整通过校验、可交由后台原子追加的规则
 */
export function parseRuleBundle(value: unknown): Rule[] {
  if (!value || typeof value !== "object")
    throw new Error("规则文件格式无效。");
  const bundle = value as Record<string, unknown>;
  if (bundle.format !== RULE_BUNDLE_FORMAT || bundle.version !== 1)
    throw new Error("不支持的规则文件版本。");
  if (
    !Array.isArray(bundle.rules) ||
    bundle.rules.length === 0 ||
    bundle.rules.length > 100
  )
    throw new Error("文件中没有规则，或规则数量超过 100 条。");

  return bundle.rules.map((candidate, index) => {
    if (!candidate || typeof candidate !== "object")
      throw new Error(`第 ${index + 1} 条规则格式无效。`);
    const value = candidate as Record<string, unknown>;
    if (
      typeof value.name !== "string" ||
      typeof value.enabled !== "boolean" ||
      typeof value.kind !== "string" ||
      typeof value.search !== "string" ||
      typeof value.replacement !== "string" ||
      (value.scope !== "hosts" && value.scope !== "all") ||
      !Array.isArray(value.hosts) ||
      !value.hosts.every((host) => typeof host === "string") ||
      typeof value.flags !== "string" ||
      typeof value.replaceAll !== "boolean" ||
      typeof value.createdAt !== "number" ||
      !Number.isFinite(value.createdAt) ||
      typeof value.updatedAt !== "number" ||
      !Number.isFinite(value.updatedAt)
    )
      throw new Error(`第 ${index + 1} 条规则字段缺失或类型错误。`);

    const rule: Rule = {
      id: typeof value.id === "string" ? value.id : "imported",
      name: value.name,
      enabled: value.enabled,
      kind: value.kind as Rule["kind"],
      search: value.search,
      replacement: value.replacement,
      scope: value.scope,
      hosts: value.hosts as string[],
      flags: value.flags,
      replaceAll: value.replaceAll,
      createdAt: value.createdAt,
      updatedAt: value.updatedAt,
    };
    const errors = validateRule(rule);
    if (errors.length)
      throw new Error(`第 ${index + 1} 条规则无效：${errors.join(" ")}`);
    return rule;
  });
}
