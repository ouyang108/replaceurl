import { browser } from "wxt/browser";
import type { RegexExecutor } from "../domain/types";
import { send } from "../platform/client";

let creating: Promise<void> | undefined;

/** 后台不能创建 Worker，通过单例 offscreen 页面持有执行环境。 */
async function ensureOffscreen(): Promise<void> {
  if (creating) return creating;
  creating = (async () => {
    if (await browser.offscreen.hasDocument()) return;
    await browser.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "在可终止的独立 Worker 中执行用户正则，保护插件响应。",
    });
  })();
  try {
    await creating;
  } finally {
    creating = undefined;
  }
}

/** 供后台规则引擎注入的隔离正则执行器。 */
export const offscreenRegex: RegexExecutor = async (request) => {
  await ensureOffscreen();
  return send({ target: "offscreen", type: "regex", request });
};
