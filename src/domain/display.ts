import type { RuleKind } from "./types";

/** 展示词集中维护，避免列表与表单使用不同名称。 */
export const KIND_LABELS: Record<RuleKind, string> = {
  hostname: "域名替换",
  prefix: "地址前缀",
  text: "普通文本",
  regex: "正则表达式",
};

/** 默认不展示参数和片段；只有用户展开详细记录才展示完整 URL。 */
export function privateUrl(value: string): string {
  try {
    const url = new URL(value);
    const hidden = !!(url.search || url.hash);
    url.search = "";
    url.hash = "";
    return url.href + (hidden ? "（参数已折叠）" : "");
  } catch {
    return "无效地址";
  }
}
