import type {
  Config,
  ConfigCommand,
  RegexRequest,
  RegexResult,
  SessionState,
} from "../domain/types";

/** UI 到后台的受控消息；不接受任意浏览器 API 名称或任意代码。 */
export type AppMessage =
  | { target: "background"; type: "snapshot" }
  | { target: "background"; type: "command"; command: ConfigCommand }
  | { target: "background"; type: "execute"; tabId: number }
  | { target: "background"; type: "pause-host"; host: string; paused: boolean }
  | { target: "background"; type: "resume-tab"; tabId: number }
  | { target: "background"; type: "clear-records" }
  | { target: "offscreen"; type: "regex"; request: RegexRequest };

/** UI 的完整初始状态，包含持久配置及当前会话。 */
export interface Snapshot {
  /** 已完成默认选择恢复的配置。 */
  config: Config;
  /** 会话内运行状态。 */
  session: SessionState;
}

/** 所有扩展消息均显式携带成功/失败，防止 Promise 异常被浏览器吞掉。 */
export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

/** 限制消息目标，具体命令仍需领域校验。 */
export function isAppMessage(value: unknown): value is AppMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return (
    (message.target === "background" || message.target === "offscreen") &&
    typeof message.type === "string"
  );
}

/** offscreen 正则服务的响应格式。 */
export type RegexReply = Reply<RegexResult>;
