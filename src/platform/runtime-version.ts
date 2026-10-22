/**
 * 内存中的同步失效标记，补足不同 Chrome API 在不同时间返回快照的竞态。
 * 只用于取消当前进程的异步任务；实际规则与保护仍由 storage 持久保存。
 */
const versions = new Map<string, number>();
const pending = new Map<string, number>();

/** 捕获规则、站点和标签页三个作用范围的当前版本。 */
export function runtimeTicket(
  host: string,
  tabId: number,
): { keys: string[]; values: number[] } {
  const keys = ["config", `host:${host}`, `tab:${tabId}`];
  return { keys, values: keys.map((key) => versions.get(key) ?? 0) };
}

/** 最终 await 结束后同步调用；既检查版本变化，也拒绝尚未完成的写入。 */
export function runtimeTicketCurrent(
  ticket: ReturnType<typeof runtimeTicket>,
): boolean {
  return ticket.keys.every(
    (key, index) =>
      !pending.get(key) && (versions.get(key) ?? 0) === ticket.values[index],
  );
}

/**
 * 写入开始和结束均失效旧任务，写入期间新建的任务也不能误用旧快照。
 * @param key config、host:主机名 或 tab:标签页 ID
 * @param task 原有的持久化任务，失败照常向调用方抛出
 */
export async function trackRuntimeChange<T>(
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  versions.set(key, (versions.get(key) ?? 0) + 1);
  pending.set(key, (pending.get(key) ?? 0) + 1);
  try {
    return await task();
  } finally {
    versions.set(key, (versions.get(key) ?? 0) + 1);
    const remaining = (pending.get(key) ?? 1) - 1;
    if (remaining) pending.set(key, remaining);
    else pending.delete(key);
  }
}
