import { browser } from "wxt/browser";
import { evaluateRules, participatingRules } from "../domain/rule-selection";
import { checkGuard } from "../domain/guard";
import { errorText } from "../domain/rules";
import { readConfig, mutateConfig } from "../platform/config-store";
import { hasSourcePermission } from "../platform/permissions";
import {
  addRecord,
  readSession,
  updateSession,
} from "../platform/session-store";
import { createQueue } from "../platform/queue";
import { offscreenRegex } from "../regex/offscreen-client";
import type { TabGuard } from "../domain/types";
import {
  runtimeTicket,
  runtimeTicketCurrent,
} from "../platform/runtime-version";

/** 每个标签页独立排队；序号让旧异步任务无法覆盖新导航。 */
const queues = new Map<number, ReturnType<typeof createQueue>>();
const generations = new Map<number, number>();

/** 标签页关闭后释放运行内存，会话内记录仍保留供诊断。 */
export function forgetTab(tabId: number): void {
  generations.delete(tabId);
  queues.delete(tabId);
  void updateSession((state) => {
    delete state.guards[String(tabId)];
    if (state.hashReloads) delete state.hashReloads[String(tabId)];
  }).catch(console.error);
}

/**
 * 将地址事件排进对应标签页；按快照中的模式和优先级寻找首个有效替换。
 * @param tabId 顶层标签页
 * @param source 事件中的完整 URL
 * @param ready 后台初始化结果，初始化失败时禁止运行
 * @returns 可直接展示在弹窗中的处理说明
 */
export function scheduleNavigation(
  tabId: number,
  source: string,
  ready: Promise<unknown>,
): Promise<string> {
  const generation = (generations.get(tabId) ?? 0) + 1;
  generations.set(tabId, generation);
  if (!queues.has(tabId)) queues.set(tabId, createQueue());
  return queues.get(tabId)!(async () => {
    await ready;
    if (generations.get(tabId) !== generation) return "已跳过过时的地址事件。";
    let parsed: URL;
    try {
      parsed = new URL(source);
    } catch {
      return "不支持的页面地址。";
    }
    if (!["http:", "https:"].includes(parsed.protocol))
      return "仅支持 HTTP/HTTPS 页面。";
    let ticket = runtimeTicket(parsed.hostname, tabId);
    let config = await readConfig();
    if (!config.enabled) return "插件已全局关闭。";
    if (!participatingRules(config).length) return "尚未选择参与执行的规则。";
    const session = await readSession();
    if (session.pausedHosts.includes(parsed.hostname))
      return "当前站点已暂停。";
    if (session.guards[String(tabId)]?.paused)
      return session.guards[String(tabId)]!.reason || "此标签页已暂停。";
    if (!(await hasSourcePermission(source)))
      return "源网站尚未授权，请在插件中授权。";

    const selection = await evaluateRules(
      config,
      source,
      offscreenRegex,
      () =>
        generations.get(tabId) === generation && runtimeTicketCurrent(ticket),
    );
    if (selection.cancelled) return "页面或配置已改变，已丢弃旧任务。";
    const { rule, result: evaluated } = selection;
    /** 仅当标签页、导航序号和配置快照仍一致时，旧结果才有资格生效。 */
    const stillCurrent = async (reservationId?: string): Promise<boolean> => {
      if (generations.get(tabId) !== generation) return false;
      const [latest, tab, running] = await Promise.all([
        readConfig(),
        browser.tabs.get(tabId).catch(() => undefined),
        readSession(),
      ]);
      return (
        !!tab &&
        tab.url === source &&
        !tab.pendingUrl &&
        latest.enabled &&
        latest.revision === config.revision &&
        (!rule ||
          participatingRules(latest).some((item) => item.id === rule.id)) &&
        !running.pausedHosts.includes(parsed.hostname) &&
        (!running.guards[String(tabId)]?.paused ||
          (!!reservationId &&
            running.guards[String(tabId)]?.reservationId === reservationId)) &&
        (!reservationId ||
          running.guards[String(tabId)]?.reservationId === reservationId) &&
        generations.get(tabId) === generation &&
        runtimeTicketCurrent(ticket)
      );
    };
    if (!(await stillCurrent())) return "页面或配置已改变，已丢弃旧任务。";
    if (selection.timeouts.length) {
      // 一次提交所有超时项；成功后仍可使用后面正常规则的结果。
      // 自己的提交使 config 标记恰好增加 2（开始/结束）；其他写入或站点状态变化都取消任务。
      const saved = await mutateConfig(
        { type: "pause-rules", rules: selection.timeouts },
        config.revision,
      );
      const after = runtimeTicket(parsed.hostname, tabId);
      if (
        saved.revision !== config.revision + 1 ||
        after.values.some(
          (value, index) =>
            value !== ticket.values[index]! + (index === 0 ? 2 : 0),
        ) ||
        !runtimeTicketCurrent(after)
      )
        return "页面或配置已改变，已丢弃旧任务。";
      config = saved;
      ticket = after;
      if (!(await stillCurrent())) return "页面或配置已改变，已丢弃旧任务。";
    }
    if (!rule) return evaluated.message;
    if (evaluated.status !== "matched" || !evaluated.target) {
      await addRecord({
        tabId,
        ruleId: rule.id,
        ruleName: rule.name,
        source,
        target: evaluated.target,
        status: evaluated.status,
        message: evaluated.message,
      });
      return evaluated.message;
    }

    const target = evaluated.target;
    let blocked = false;
    let reason = "";
    const reservationId = crypto.randomUUID();
    let previousGuard: TabGuard | undefined;
    const sourceWithoutHash = new URL(source);
    sourceWithoutHash.hash = "";
    const targetWithoutHash = new URL(target);
    targetWithoutHash.hash = "";
    const hashOnly = sourceWithoutHash.href === targetWithoutHash.href;
    // 在共享写队列中再次读取最新保护，先写入再导航，后台休眠不会清空计数。
    await updateSession((state) => {
      previousGuard = structuredClone(state.guards[String(tabId)]);
      const checked = checkGuard(
        state.guards[String(tabId)],
        source,
        target,
        Date.now(),
      );
      state.guards[String(tabId)] = { ...checked.state, reservationId };
      if (hashOnly && !checked.blocked) {
        state.hashReloads ??= {};
        state.hashReloads[String(tabId)] = {
          target,
          revision: config.revision,
          expires: Date.now() + 10000,
        };
      }
      blocked = checked.blocked;
      reason = checked.state.reason ?? "";
    });
    /** 只回滚自己的预留，不覆盖用户恢复标签页或其他任务产生的新状态。 */
    const rollback = () =>
      updateSession((state) => {
        if (state.guards[String(tabId)]?.reservationId !== reservationId)
          return;
        if (previousGuard) state.guards[String(tabId)] = previousGuard;
        else delete state.guards[String(tabId)];
        if (state.hashReloads?.[String(tabId)]?.target === target)
          delete state.hashReloads[String(tabId)];
      });
    let committed = false;
    try {
      // 权限查询也是异步边界，必须在它完成之后再次检查配置与页面。
      if (!(await hasSourcePermission(source))) {
        await rollback();
        return "源网站权限已撤销，已取消导航。";
      }
      if (!(await stillCurrent(reservationId))) {
        await rollback();
        return "页面或配置已改变，已取消导航。";
      }
      if (blocked) {
        committed = true;
        await addRecord({
          tabId,
          ruleId: rule.id,
          ruleName: rule.name,
          source,
          target,
          status: "protected",
          message: reason,
        });
        return reason;
      }
      await browser.tabs.update(tabId, { url: target });
      committed = true;
      await addRecord({
        tabId,
        ruleId: rule.id,
        ruleName: rule.name,
        source,
        target,
        status: "navigated",
        message: "已加载替换后的地址。",
      });
      return "已加载替换后的地址。";
    } catch (error) {
      if (!committed) await rollback();
      const message = `加载目标失败：${errorText(error)}`;
      await addRecord({
        tabId,
        ruleId: rule.id,
        ruleName: rule.name,
        source,
        target,
        status: "error",
        message,
      });
      return message;
    }
  });
}
