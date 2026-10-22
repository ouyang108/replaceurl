/**
 * 创建失败后仍可继续使用的串行队列，保证 read-modify-write 不丢失其他页面的更改。
 * @returns 接收异步任务并返回该任务独立结果的排队函数
 */
export function createQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.catch(() => undefined);
    return result;
  };
}
