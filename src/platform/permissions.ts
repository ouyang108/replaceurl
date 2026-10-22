import { browser } from "wxt/browser";
import type { Rule } from "../domain/types";

/** 站点作用范围转换成可选授权模式；通配子域的根域排除由规则引擎再次保证。 */
export function ruleOrigins(rule: Rule): string[] {
  if (rule.scope === "all") return ["http://*/*", "https://*/*"];
  return [
    ...new Set(
      rule.hosts.flatMap((host) => [`http://${host}/*`, `https://${host}/*`]),
    ),
  ];
}

/** 确认整个规则的来源站点授权是否完整。 */
export async function hasRulePermission(rule: Rule): Promise<boolean> {
  const origins = ruleOrigins(rule);
  return origins.length > 0 && browser.permissions.contains({ origins });
}

/** 真实执行只需检查当前源站点，端口不会改变主机名权限。 */
export async function hasSourcePermission(source: string): Promise<boolean> {
  const url = new URL(source);
  return browser.permissions.contains({
    origins: [`${url.protocol}//${url.hostname}/*`],
  });
}

/** 仅从 UI 的直接点击处理函数调用，保持 Chrome 的用户手势授权上下文。 */
export function requestRulePermission(rule: Rule): Promise<boolean> {
  return browser.permissions.request({ origins: ruleOrigins(rule) });
}
