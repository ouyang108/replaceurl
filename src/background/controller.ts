import { browser } from "wxt/browser";
import { mutateConfig, readConfig } from "../platform/config-store";
import { readSession, updateSession } from "../platform/session-store";
import type { AppMessage } from "../platform/messages";
import { scheduleNavigation } from "./processor";
import { validHost } from "../domain/rules";
import { trackRuntimeChange } from "../platform/runtime-version";

/** 后台消息路由只操作本扩展拥有的数据，不提供任意 Chrome API 代理。 */
export async function handleMessage(
  message: Exclude<AppMessage, { target: "offscreen" }>,
  ready: Promise<unknown>,
): Promise<unknown> {
  await ready;
  switch (message.type) {
    case "snapshot":
      return { config: await readConfig(), session: await readSession() };
    case "command":
      return mutateConfig(message.command);
    case "execute": {
      if (!Number.isInteger(message.tabId)) throw new Error("标签页无效。");
      const tab = await browser.tabs.get(message.tabId);
      if (!tab.url) throw new Error("无法读取当前页面地址。");
      return scheduleNavigation(message.tabId, tab.url, ready);
    }
    case "pause-host": {
      if (!validHost(message.host)) throw new Error("站点主机名无效。");
      return trackRuntimeChange(`host:${message.host}`, () =>
        updateSession((state) => {
          state.pausedHosts = state.pausedHosts.filter(
            (host) => host !== message.host,
          );
          if (message.paused) state.pausedHosts.push(message.host);
        }),
      );
    }
    case "resume-tab":
      if (!Number.isInteger(message.tabId)) throw new Error("标签页无效。");
      return trackRuntimeChange(`tab:${message.tabId}`, () =>
        updateSession((state) => {
          delete state.guards[String(message.tabId)];
        }),
      );
    case "clear-records":
      return updateSession((state) => {
        state.records = [];
      });
    default:
      throw new Error("不支持的插件操作。");
  }
}
