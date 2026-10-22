import { browser } from "wxt/browser";
import { applyCommand, restoreConfig } from "../domain/config";
import type { Config, ConfigCommand } from "../domain/types";
import { createQueue } from "./queue";
import { trackRuntimeChange } from "./runtime-version";

/** 本地配置的唯一存储键。 */
export const CONFIG_KEY = "replace-url.config.v1";
const enqueue = createQueue();

/** 从本机持久化快照读取，损坏时抛错而不是重置用户数据。 */
export async function readConfig(): Promise<Config> {
  const stored = await browser.storage.local.get(CONFIG_KEY);
  return restoreConfig(stored[CONFIG_KEY]);
}

/** 初始化并保存首次默认选择/失效选择修复；只在后台调用。 */
export function initializeConfig(): Promise<Config> {
  return enqueue(async () => {
    const stored = await browser.storage.local.get(CONFIG_KEY);
    const restored = restoreConfig(stored[CONFIG_KEY]);
    if (JSON.stringify(stored[CONFIG_KEY]) !== JSON.stringify(restored))
      await browser.storage.local.set({ [CONFIG_KEY]: restored });
    return restored;
  });
}

/** 后台独占提交入口；异步计算结果可提供预期版本，防止旧任务修改新规则。 */
export function mutateConfig(
  command: ConfigCommand,
  expectedRevision?: number,
): Promise<Config> {
  return trackRuntimeChange("config", () =>
    enqueue(async () => {
      const current = await readConfig();
      if (
        expectedRevision !== undefined &&
        current.revision !== expectedRevision
      )
        return current;
      const next = applyCommand(current, command);
      await browser.storage.local.set({ [CONFIG_KEY]: next });
      return next;
    }),
  );
}
