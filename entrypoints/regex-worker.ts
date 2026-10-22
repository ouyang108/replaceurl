import "../src/regex/worker";

/**
 * 将正则 Worker 注册为 WXT 的独立脚本入口。
 * 导入模块负责注册消息和发送 ready；WXT 在两种模式下均将依赖打包为本地 IIFE。
 * 该脚本仅由页面通过 Worker 加载，不注册为网页内容脚本，也不访问 DOM。
 */
export default defineUnlistedScript(() => {});
