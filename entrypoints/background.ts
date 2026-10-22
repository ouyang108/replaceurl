import { browser } from "wxt/browser";
import { initializeConfig } from "../src/platform/config-store";
import { isAppMessage } from "../src/platform/messages";
import { errorText } from "../src/domain/rules";
import { handleMessage } from "../src/background/controller";
import { forgetTab, scheduleNavigation } from "../src/background/processor";
import { completeHashReload } from "../src/background/hash-reload";

/** 导航监听同步注册；配置恢复完成之前，排队任务不得进行真实替换。 */
export default defineBackground(() => {
  const ready = initializeConfig();
  void ready.catch((error) =>
    console.error("初始化失败，插件已停止导航：", error),
  );

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (
      sender.id !== browser.runtime.id ||
      !isAppMessage(message) ||
      message.target !== "background"
    )
      return;
    return handleMessage(message, ready).then(
      (data) => ({ ok: true, data }),
      (error) => ({ ok: false, error: errorText(error) }),
    );
  });

  /** committed 覆盖新页面/刷新/前进后退，另两种事件补齐 SPA 和片段变化。 */
  const onAddress = (details: {
    tabId: number;
    frameId: number;
    url: string;
  }) => {
    if (details.frameId !== 0 || details.tabId < 0) return;
    void scheduleNavigation(details.tabId, details.url, ready).catch((error) =>
      console.error("地址处理失败：", error),
    );
  };
  browser.webNavigation.onCommitted.addListener(onAddress);
  browser.webNavigation.onHistoryStateUpdated.addListener(onAddress);
  browser.webNavigation.onReferenceFragmentUpdated.addListener((details) => {
    if (details.frameId !== 0 || details.tabId < 0) return;
    void ready
      .then(async () => {
        if (!(await completeHashReload(details.tabId, details.url)))
          onAddress(details);
      })
      .catch((error) => console.error("片段导航处理失败：", error));
  });
  browser.tabs.onRemoved.addListener(forgetTab);
});
