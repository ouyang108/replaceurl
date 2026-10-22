import type { Evaluation, RegexExecutor, Rule } from "./types";
import { evaluateRegex } from "../regex/evaluate";

/** 将错误统一转换为用户可读内容，同时保留原始错误便于定位。 */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 验证纯主机名，不接收协议、凭据、端口或路径；支持 IPv4/IPv6。 */
export function validHost(host: string): boolean {
  if (!host || /[\s/@?#]/.test(host)) return false;
  try {
    const url = new URL(`https://${host}/`);
    return !url.port && url.hostname.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

/** 精确/子域通配范围匹配；通配范围不隐式覆盖根域。 */
export function inScope(rule: Rule, hostname: string): boolean {
  if (rule.scope === "all") return true;
  return rule.hosts.some((value) => {
    const host = value.toLowerCase();
    return host.startsWith("*.")
      ? hostname.endsWith(`.${host.slice(2)}`)
      : hostname === host;
  });
}

/** 校验完整规则，不执行正则，返回可逐条展示的中文错误。 */
export function validateRule(rule: Rule): string[] {
  const errors: string[] = [];
  if (!rule.id || typeof rule.id !== "string") errors.push("规则 ID 无效。");
  if (
    typeof rule.name !== "string" ||
    !rule.name.trim() ||
    rule.name.trim().length > 50
  )
    errors.push("规则名称需要 1～50 个字符。");
  if (!["hostname", "prefix", "text", "regex"].includes(rule.kind))
    errors.push("请选择有效的替换类型。");
  if (typeof rule.search !== "string" || !rule.search.length)
    errors.push("查找内容不能为空。");
  if (typeof rule.replacement !== "string") errors.push("替换内容必须是文本。");
  if (rule.scope !== "all" && rule.scope !== "hosts")
    errors.push("请选择有效的作用范围。");
  if (
    !Array.isArray(rule.hosts) ||
    (rule.scope === "hosts" &&
      (!rule.hosts.length ||
        rule.hosts.some(
          (host) =>
            typeof host !== "string" ||
            !validHost(host.startsWith("*.") ? host.slice(2) : host),
        )))
  )
    errors.push("请填写有效的主机名范围，例如 example.com 或 *.example.com。");
  if (typeof rule.enabled !== "boolean" || typeof rule.replaceAll !== "boolean")
    errors.push("规则开关配置无效。");
  if (
    rule.kind === "hostname" &&
    (!validHost(rule.search) || !validHost(rule.replacement))
  )
    errors.push("域名模式仅接受主机名，不包含协议、端口和路径。");
  if (rule.kind === "prefix") {
    try {
      const url = new URL(rule.search);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        throw new Error();
    } catch {
      errors.push("地址前缀必须是有效的 HTTP/HTTPS 地址。");
    }
  }
  if (rule.kind === "regex") {
    if (
      typeof rule.flags !== "string" ||
      !/^(?!.*(.).*\1)[gi]*$/.test(rule.flags)
    )
      errors.push("正则标志只支持不重复的 g、i。");
    try {
      new RegExp(rule.search, rule.flags);
    } catch (error) {
      errors.push(`正则表达式无效：${errorText(error)}`);
    }
  }
  return errors;
}

/** 创建默认草稿；调用方可填写当前站点，默认不提供实际执行的示例配置。 */
export function newRule(hostname = ""): Rule {
  return {
    id: crypto.randomUUID(),
    name: "",
    enabled: true,
    kind: "text",
    search: "",
    replacement: "",
    scope: "hosts",
    hosts: hostname ? [hostname] : [],
    flags: "",
    replaceAll: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/**
 * 统一规则评估入口，不执行浏览器导航。
 * @param rule 当前唯一选中的规则
 * @param source 浏览器提供的完整 URL，不预先解码
 * @param executeRegex 运行时必须注入可终止的隔离执行器
 * @returns 合法目标、捕获组及中文结果
 */
export async function evaluateRule(
  rule: Rule,
  source: string,
  executeRegex: RegexExecutor = async (request) => evaluateRegex(request),
): Promise<Evaluation> {
  const result = (
    status: Evaluation["status"],
    message: string,
    extra: Partial<Evaluation> = {},
  ): Evaluation => ({ source, status, message, ...extra });
  let original: URL;
  try {
    original = new URL(source);
    if (!["http:", "https:"].includes(original.protocol)) throw new Error();
  } catch {
    return result("invalid", "请输入有效的绝对 HTTP/HTTPS 地址。");
  }
  if (!rule.enabled || rule.pausedReason)
    return result("no-match", rule.pausedReason || "当前规则已关闭。");
  const errors = validateRule(rule);
  if (errors.length) return result("invalid", errors.join(" "));
  if (!inScope(rule, original.hostname.toLowerCase()))
    return result("no-match", "当前地址不在此规则的作用范围内。");
  let target = source;
  let captures: Record<string, string> | undefined;
  let matched = false;
  try {
    switch (rule.kind) {
      case "hostname":
        matched = original.hostname.toLowerCase() === rule.search.toLowerCase();
        if (matched) {
          const changed = new URL(source);
          changed.hostname = rule.replacement;
          target = changed.href;
        }
        break;
      case "prefix":
        matched = source.startsWith(rule.search);
        if (matched)
          target = rule.replacement + source.slice(rule.search.length);
        break;
      case "text":
        matched = source.includes(rule.search);
        // 使用函数替换确保 $1、$& 按普通文本插入，而不是解释模板。
        if (matched)
          target = rule.replaceAll
            ? source.split(rule.search).join(rule.replacement)
            : source.replace(rule.search, () => rule.replacement);
        break;
      case "regex": {
        const regex = await executeRegex({
          source,
          pattern: rule.search,
          flags: rule.flags,
          replacement: rule.replacement,
        });
        matched = regex.matched;
        target = regex.target;
        captures = regex.captures;
        break;
      }
    }
  } catch (error) {
    const message = errorText(error);
    return result(message.includes("超时") ? "timeout" : "invalid", message);
  }
  if (!matched) return result("no-match", "当前地址没有匹配选中的规则。");
  try {
    const parsed = new URL(target);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    )
      throw new Error();
    target = parsed.href;
  } catch {
    return result(
      "invalid",
      "替换结果不是有效且无账号密码的 HTTP/HTTPS 地址。",
      { captures },
    );
  }
  if (target === original.href)
    return result("unchanged", "替换结果与原地址相同，已跳过。", {
      target,
      captures,
    });
  return result("matched", "已匹配，可加载目标地址。", { target, captures });
}
