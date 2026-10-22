import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { browser } from "wxt/browser";
import { ElMessage } from "element-plus";
import { emptyConfig, selectedRule } from "../domain/config";
import { errorText } from "../domain/rules";
import type { Config, ConfigCommand, SessionState } from "../domain/types";
import type { Snapshot } from "../platform/messages";
import { send } from "../platform/client";
import { CONFIG_KEY } from "../platform/config-store";
import { SESSION_KEY } from "../platform/session-store";

/** 窗口级状态：后台是唯一写入者，界面只在写成功或收到变更事件后更新。 */
export function useExtensionState() {
  const config = shallowRef<Config>(emptyConfig());
  const session = shallowRef<SessionState>({
    pausedHosts: [],
    guards: {},
    records: [],
  });
  const ready = ref(false);
  const busy = ref(false);
  const error = ref("");
  const permissionRevision = ref(0);
  const currentRule = computed(() => selectedRule(config.value));

  /** 所有界面动作统一处理忙碌和失败，不乐观修改配置。 */
  async function perform<T>(
    task: () => Promise<T>,
    success = "",
  ): Promise<T | undefined> {
    if (busy.value) return undefined;
    busy.value = true;
    try {
      const result = await task();
      if (success) ElMessage.success(success);
      return result;
    } catch (cause) {
      ElMessage.error(errorText(cause));
      return undefined;
    } finally {
      busy.value = false;
    }
  }

  /** 提交意图而非旧快照，避免两个页面同时操作造成覆盖。 */
  async function command(
    value: ConfigCommand,
    success = "",
  ): Promise<Config | undefined> {
    return perform(async () => {
      const saved = await send<Config>({
        target: "background",
        type: "command",
        command: value,
      });
      if (saved.revision >= config.value.revision) config.value = saved;
      return saved;
    }, success);
  }

  /** 权限变动通知仅触发重新查询，不缓存错误的“已授权”结论。 */
  const onPermission = () => {
    permissionRevision.value++;
  };
  const onStorage = (
    changes: Record<string, { newValue?: unknown }>,
    area: string,
  ) => {
    if (area === "local" && changes[CONFIG_KEY]?.newValue) {
      const next = changes[CONFIG_KEY].newValue as Config;
      if (next.revision >= config.value.revision) config.value = next;
    }
    if (area === "session" && changes[SESSION_KEY]?.newValue)
      session.value = changes[SESSION_KEY].newValue as SessionState;
  };

  onMounted(async () => {
    browser.storage.onChanged.addListener(onStorage);
    browser.permissions.onAdded.addListener(onPermission);
    browser.permissions.onRemoved.addListener(onPermission);
    try {
      const snapshot = await send<Snapshot>({
        target: "background",
        type: "snapshot",
      });
      if (snapshot.config.revision >= config.value.revision)
        config.value = snapshot.config;
      session.value = snapshot.session;
      ready.value = true;
    } catch (cause) {
      error.value = errorText(cause);
    }
  });
  onUnmounted(() => {
    browser.storage.onChanged.removeListener(onStorage);
    browser.permissions.onAdded.removeListener(onPermission);
    browser.permissions.onRemoved.removeListener(onPermission);
  });

  return {
    config,
    session,
    ready,
    busy,
    error,
    currentRule,
    permissionRevision,
    perform,
    command,
  };
}
