import type { Config, Evaluation, RegexExecutor, Rule } from "./types";
import { evaluateRule } from "./rules";

/** 按配置列表顺序获取参与项，保留关闭项用于展示；计算时再检查开关和站点。 */
export function participatingRules(config: Config): Rule[] {
  if (config.executionMode === "all") return config.rules;
  if (config.executionMode === "multiple") {
    const ids = new Set(config.selectedRuleIds);
    return config.rules.filter((rule) => ids.has(rule.id));
  }
  return config.rules.filter((rule) => rule.id === config.selectedRuleId);
}

/** 一次地址评估的结果和诊断；预览不持久化，后台单独保存超时暂停状态。 */
export interface RuleSelection {
  /** 命中的规则；无命中时可能是用于解释失败的首条规则。 */
  rule?: Rule;
  /** 首条有效替换，或无法替换的原因。 */
  result: Evaluation;
  /** 此次评估发生超时的规则，后台统一暂停。 */
  timeouts: { id: string; reason: string }[];
  /** 配置或页面已变化，调用方必须丢弃结果。 */
  cancelled: boolean;
}

/**
 * 所有参与规则均匹配原地址，返回第一条产生有效变化的结果，不在一次评估中串联替换。
 * @param config 已恢复的配置快照（全局/站点暂停由调用方控制，允许关闭时仍预览）
 * @param source 本次完整原地址
 * @param executor 运行时须注入可终止的正则 Worker；领域测试可以使用默认执行器
 * @param isCurrent 每次异步计算前后检查过时状态，防止取消后继续计算后续正则
 */
export async function evaluateRules(
  config: Config,
  source: string,
  executor?: RegexExecutor,
  isCurrent: () => boolean = () => true,
): Promise<RuleSelection> {
  const candidates = participatingRules(config);
  const selection: RuleSelection = {
    result: {
      source,
      status: "no-match",
      message: candidates.length
        ? "当前地址没有可产生有效替换的规则。"
        : "尚未选择参与执行的规则。",
    },
    timeouts: [],
    cancelled: false,
  };
  try {
    if (!["http:", "https:"].includes(new URL(source).protocol))
      throw new Error();
  } catch {
    selection.result = {
      source,
      status: "invalid",
      message: "请输入有效的绝对 HTTP/HTTPS 地址。",
    };
    return selection;
  }
  for (const rule of candidates) {
    if (!isCurrent()) return { ...selection, cancelled: true };
    const result = await evaluateRule(rule, source, executor);
    if (!isCurrent()) return { ...selection, cancelled: true };
    if (result.status === "timeout")
      selection.timeouts.push({ id: rule.id, reason: result.message });
    if (result.status === "matched") return { ...selection, rule, result };
    if (
      config.executionMode === "single" ||
      (!selection.rule && result.status !== "no-match")
    ) {
      selection.rule = rule;
      selection.result = result;
    }
  }
  return selection;
}
