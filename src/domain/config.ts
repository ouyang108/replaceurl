import type { Config, ConfigCommand, Rule } from "./types";
import { validateRule } from "./rules";

/** 无规则时全局默认开启，不产生任何导航。 */
export function emptyConfig(): Config {
  return {
    schemaVersion: 1,
    revision: 0,
    enabled: true,
    rules: [],
    selectedRuleId: null,
    executionMode: "single",
    selectedRuleIds: [],
  };
}

/** 恢复本地快照，修复缺失选择；遇到损坏或未知版本拒绝覆盖原数据。 */
export function restoreConfig(value: unknown): Config {
  if (value === undefined || value === null) return emptyConfig();
  const config = value as Config;
  if (
    config.schemaVersion !== 1 ||
    !Array.isArray(config.rules) ||
    config.rules.length > 100 ||
    typeof config.enabled !== "boolean" ||
    !Number.isSafeInteger(config.revision) ||
    config.revision < 0
  )
    throw new Error("本地配置格式无效，请备份后检查，插件已停止处理。");
  const ids = new Set<string>();
  for (const rule of config.rules) {
    if (!rule || validateRule(rule).length || ids.has(rule.id))
      throw new Error("本地规则配置损坏，请保留数据并检查。");
    ids.add(rule.id);
  }
  const executionMode = config.executionMode ?? "single";
  if (
    !["single", "multiple", "all"].includes(executionMode) ||
    (config.selectedRuleIds !== undefined &&
      (!Array.isArray(config.selectedRuleIds) ||
        config.selectedRuleIds.some((id) => typeof id !== "string")))
  )
    throw new Error("规则运行模式或多选配置无效。");
  const selectedRuleId = ids.has(config.selectedRuleId ?? "")
    ? config.selectedRuleId
    : (config.rules[0]?.id ?? null);
  return {
    ...structuredClone(config),
    selectedRuleId,
    executionMode,
    // 只在旧快照没有多选字段时继承单选项；显式清空后不能自动回退。
    selectedRuleIds: [
      ...new Set(
        config.selectedRuleIds ?? (selectedRuleId ? [selectedRuleId] : []),
      ),
    ].filter((id) => ids.has(id)),
  };
}

/** 获取用户唯一选择的规则，不按匹配结果自动回退。 */
export function selectedRule(config: Config): Rule | undefined {
  return config.rules.find((rule) => rule.id === config.selectedRuleId);
}

/** 将一条用户意图应用到最新完整快照；无效命令抛错，不修改原对象。 */
export function applyCommand(current: Config, command: ConfigCommand): Config {
  const next = structuredClone(current);
  const find = (id: string): Rule => {
    const found = next.rules.find((rule) => rule.id === id);
    if (!found) throw new Error("规则已不存在，请刷新列表。");
    return found;
  };
  switch (command.type) {
    case "set-execution-mode":
      if (!["single", "multiple", "all"].includes(command.mode))
        throw new Error("运行模式无效。");
      next.executionMode = command.mode;
      break;
    case "select-rules":
      if (!Array.isArray(command.ids) || command.ids.length > 100)
        throw new Error("多选规则列表无效。");
      command.ids.forEach(find);
      next.selectedRuleIds = [...new Set(command.ids)];
      break;
    case "set-rule-participation":
      find(command.id);
      if (typeof command.selected !== "boolean")
        throw new Error("选择状态无效。");
      next.selectedRuleIds = (next.selectedRuleIds ?? []).filter(
        (id) => id !== command.id,
      );
      if (command.selected) next.selectedRuleIds.push(command.id);
      break;
    case "pause-rules":
      for (const item of command.rules)
        find(item.id).pausedReason = item.reason;
      break;
    case "save-rule": {
      const normalized = {
        ...command.rule,
        name: command.rule.name.trim(),
        hosts: command.rule.hosts.map((host) => host.trim().toLowerCase()),
        updatedAt: Date.now(),
      };
      const errors = validateRule(normalized);
      if (errors.length) throw new Error(errors.join(" "));
      const index = next.rules.findIndex((rule) => rule.id === normalized.id);
      if (index >= 0) next.rules[index] = normalized;
      else {
        if (next.rules.length >= 100) throw new Error("最多保存 100 条规则。");
        next.rules.push(normalized);
      }
      break;
    }
    case "import-rules": {
      if (!Array.isArray(command.rules) || command.rules.length === 0)
        throw new Error("导入文件中没有可用规则。");
      if (next.rules.length + command.rules.length > 100)
        throw new Error("最多保存 100 条规则，请先删除部分规则后重试。");

      // 先验证整批数据，再统一写入，确保坏文件不会造成部分导入。
      const imported = command.rules.map((candidate, index) => {
        if (!candidate || typeof candidate !== "object")
          throw new Error(`第 ${index + 1} 条导入规则格式无效。`);
        const normalized = structuredClone(candidate);
        normalized.id = crypto.randomUUID();
        normalized.name = normalized.name.trim();
        normalized.hosts = normalized.hosts.map((host) =>
          host.trim().toLowerCase(),
        );
        normalized.updatedAt = Date.now();
        delete normalized.pausedReason;
        const errors = validateRule(normalized);
        if (errors.length)
          throw new Error(
            `第 ${index + 1} 条导入规则无效：${errors.join(" ")}`,
          );
        return normalized;
      });
      next.rules.push(...imported);
      break;
    }
    case "delete-rule":
      find(command.id);
      next.rules = next.rules.filter((rule) => rule.id !== command.id);
      break;
    case "select-rule":
      find(command.id);
      next.selectedRuleId = command.id;
      break;
    case "move-rule": {
      find(command.id);
      if (command.direction !== -1 && command.direction !== 1)
        throw new Error("排序方向无效。");
      const index = next.rules.findIndex((rule) => rule.id === command.id);
      const destination = index + command.direction;
      if (destination >= 0 && destination < next.rules.length)
        [next.rules[index], next.rules[destination]] = [
          next.rules[destination]!,
          next.rules[index]!,
        ];
      break;
    }
    case "toggle-rule": {
      const rule = find(command.id);
      rule.enabled = command.enabled;
      if (command.enabled) delete rule.pausedReason;
      rule.updatedAt = Date.now();
      break;
    }
    case "set-enabled":
      next.enabled = command.enabled;
      break;
    case "pause-rule":
      find(command.id).pausedReason = command.reason;
      break;
    default:
      throw new Error("未知的配置操作。");
  }
  next.revision++;
  return restoreConfig(next);
}
