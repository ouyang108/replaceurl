import type { RegexRequest, RegexResult } from "../domain/types";

/**
 * 仅执行一次 JS 正则替换。运行时调用必须放进可终止 Worker，不能在后台主线程执行。
 * @param request 正则源码、标志、URL 和模板
 * @returns 替换文本和首次匹配捕获组
 */
export function evaluateRegex(request: RegexRequest): RegexResult {
  const expression = new RegExp(request.pattern, request.flags);
  const match = expression.exec(request.source);
  const captures: Record<string, string> = {};
  if (match) {
    for (let index = 1; index < match.length; index++)
      captures[String(index)] = match[index] ?? "";
    Object.assign(captures, match.groups ?? {});
  }
  // exec 会修改带 g 的 lastIndex，替换前重置，保证测试和真实运行一致。
  expression.lastIndex = 0;
  return {
    matched: match !== null,
    target: request.source.replace(expression, request.replacement),
    captures,
  };
}
