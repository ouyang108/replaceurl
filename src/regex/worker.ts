import { evaluateRegex } from "./evaluate";
import type { RegexRequest } from "../domain/types";
import { errorText } from "../domain/rules";

/** Worker 只接受一次运算，由创建者在成功、失败或超时时终止。 */
self.onmessage = (event: MessageEvent<RegexRequest>) => {
  try {
    self.postMessage({ ok: true, data: evaluateRegex(event.data) });
  } catch (error) {
    self.postMessage({ ok: false, error: `正则处理失败：${errorText(error)}` });
  }
};
// 就绪后再计时，不将首次加载 Worker 的模块时间误判为正则超时。
self.postMessage({ ready: true });
