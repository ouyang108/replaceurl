import { browser } from "wxt/browser";
import { isAppMessage } from "../../src/platform/messages";
import { isolatedRegex } from "../../src/regex/isolated";
import { errorText } from "../../src/domain/rules";

/** 非 offscreen 消息返回 undefined，让后台接收者处理，避免抢占其他消息响应。 */
browser.runtime.onMessage.addListener((message: unknown, sender) => {
  if (
    sender.id !== browser.runtime.id ||
    !isAppMessage(message) ||
    message.target !== "offscreen" ||
    message.type !== "regex"
  )
    return;
  return isolatedRegex(message.request).then(
    (data) => ({ ok: true, data }),
    (error) => ({ ok: false, error: errorText(error) }),
  );
});
