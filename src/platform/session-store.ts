import { browser } from "wxt/browser";
import type { ExecutionRecord, SessionState } from "../domain/types";
import { createQueue } from "./queue";

/** 会话数据键；storage.session 可跨后台休眠保留，不跨浏览器重启。 */
export const SESSION_KEY = "replace-url.session.v1";
const enqueue = createQueue();

/** 获取会话内的暂停、循环保护及运行记录。 */
export async function readSession(): Promise<SessionState> {
  const stored = await browser.storage.session.get(SESSION_KEY);
  return (
    (stored[SESSION_KEY] as SessionState | undefined) ?? {
      pausedHosts: [],
      guards: {},
      records: [],
    }
  );
}

/** 所有标签页共享一个写队列，防止不同标签页互相覆盖状态。 */
export function updateSession(
  update: (state: SessionState) => void,
): Promise<SessionState> {
  return enqueue(async () => {
    const state = await readSession();
    update(state);
    await browser.storage.session.set({ [SESSION_KEY]: state });
    return state;
  });
}

/** 添加记录并截断到最近 100 条，查询信息只保留在浏览器会话中。 */
export function addRecord(
  record: Omit<ExecutionRecord, "id" | "time">,
): Promise<SessionState> {
  return updateSession((state) => {
    state.records.unshift({
      ...record,
      id: crypto.randomUUID(),
      time: Date.now(),
    });
    state.records = state.records.slice(0, 100);
  });
}
