import type { TabGuard } from "./types";

/**
 * 在实际导航前检查循环与滚动次数，返回新状态，调用方必须先保存再导航。
 * @param previous 会话内旧保护状态
 * @param source 当前源地址
 * @param target 将要导航的目标
 * @param now 当前时间戳
 */
export function checkGuard(
  previous: TabGuard | undefined,
  source: string,
  target: string,
  now: number,
): { blocked: boolean; state: TabGuard } {
  let state = structuredClone(
    previous ?? { visited: [], times: [], lastAutomatic: 0, paused: false },
  );
  if (state.paused) return { blocked: true, state };
  if (now - state.lastAutomatic > 10000)
    state = { visited: [], times: [], lastAutomatic: 0, paused: false };
  state.times = state.times.filter((time) => now - time < 10000);
  if (state.visited.includes(target) || target === source) {
    state.paused = true;
    state.reason = "检测到循环跳转，已暂停此标签页。";
  } else if (state.times.length >= 3) {
    state.paused = true;
    state.reason = "10 秒内自动跳转已达 3 次，已暂停此标签页。";
  } else {
    state.visited = [...new Set([...state.visited, source, target])];
    state.times.push(now);
    state.lastAutomatic = now;
  }
  return { blocked: state.paused, state };
}
