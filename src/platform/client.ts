import { browser } from "wxt/browser";
import type { AppMessage, Reply } from "./messages";

/** 发送扩展内消息，统一把中文错误变成可由 UI 捕获的异常。 */
export async function send<T>(message: AppMessage): Promise<T> {
  const reply = (await browser.runtime.sendMessage(message)) as
    Reply<T> | undefined;
  if (!reply) throw new Error("插件后台未响应，请重新打开插件后重试。");
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}
