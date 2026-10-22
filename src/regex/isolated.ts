import { browser } from "wxt/browser";
import type { RegexExecutor } from "../domain/types";
import type { RegexReply } from "../platform/messages";

/**
 * 在独立 Worker 执行正则；100ms 后直接 terminate，能够中止灾难性回溯。
 * Worker 启动有单独的 5 秒上限，启动失败不应被当作规则计算超时。
 */
export const isolatedRegex: RegexExecutor = (request) =>
  new Promise((resolve, reject) => {
    // Vite 的 ?worker 在开发模式指向 HTTP 服务，会被扩展的 worker-src 'self' 拦截。
    // 使用 WXT 独立脚本入口：开发和生产均生成本地文件，不依赖跨源加载或放宽 CSP。
    const worker = new Worker(browser.runtime.getURL("/regex-worker.js"));
    let timer = setTimeout(
      () => finish(new Error("正则工作线程启动失败，请重试。")),
      5000,
    );
    let finished = false;
    /** 清理资源且只结算一次，避免消息与超时同时到达导致泄漏。 */
    function finish(error?: Error, reply?: RegexReply) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(error);
      else if (reply?.ok) resolve(reply.data);
      else
        reject(new Error(reply && !reply.ok ? reply.error : "正则执行失败。"));
    }
    worker.onmessage = (event: MessageEvent<RegexReply | { ready: true }>) => {
      if ("ready" in event.data) {
        clearTimeout(timer);
        timer = setTimeout(
          () => finish(new Error("正则处理超时（100ms），请简化表达式。")),
          100,
        );
        worker.postMessage(request);
      } else finish(undefined, event.data);
    };
    worker.onerror = () => finish(new Error("正则工作线程加载或执行失败。"));
  });
