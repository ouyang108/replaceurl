import { browser } from "wxt/browser";
import { readConfig } from "../platform/config-store";
import { readSession, updateSession } from "../platform/session-store";
import {
  runtimeTicket,
  runtimeTicketCurrent,
} from "../platform/runtime-version";

/**
 * Chrome 对纯片段变化不加载新文档，等待导航确认后消费标记并刷新一次。
 * 先删除会话标记再刷新，随后的 committed 事件不会再次刷新。
 * @returns 是否消费了插件自己产生的片段变化，普通片段事件仍交给规则处理
 */
export async function completeHashReload(
  tabId: number,
  url: string,
): Promise<boolean> {
  const ticket = runtimeTicket(new URL(url).hostname, tabId);
  let pending:
    { target: string; revision: number; expires: number } | undefined;
  await updateSession((state) => {
    pending = state.hashReloads?.[String(tabId)];
    if (pending) delete state.hashReloads![String(tabId)];
  });
  if (!pending || pending.target !== url || pending.expires < Date.now())
    return false;
  const [config, tab, session] = await Promise.all([
    readConfig(),
    browser.tabs.get(tabId).catch(() => undefined),
    readSession(),
  ]);
  if (
    config.enabled &&
    config.revision === pending.revision &&
    tab?.url === url &&
    !tab.pendingUrl &&
    !session.pausedHosts.includes(new URL(url).hostname) &&
    !session.guards[String(tabId)]?.paused &&
    runtimeTicketCurrent(ticket)
  )
    await browser.tabs.reload(tabId);
  return true;
}
