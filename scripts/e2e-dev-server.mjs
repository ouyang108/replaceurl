import { createServer } from "wxt";
import { createServer as createHttpServer } from "node:http";

/** 使用独立端口与输出目录，复现 pnpm dev 的资源加载方式且不覆盖用户开发插件。 */
const server = await createServer({
  outDir: ".output/e2e-dev",
  webExt: { disabled: true },
  dev: { server: { port: 3187, strictPort: true } },
});
await server.start();

// Vite 会先监听端口再生成 manifest；另开就绪探针，避免测试复制尚未写完的扩展。
const readiness = createHttpServer((_request, response) => {
  response.end("ready");
});
readiness.listen(3188, "127.0.0.1");

/** 由 Playwright 管理服务生命周期，退出时关闭监听与文件观察器。 */
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    readiness.close();
    await server.stop();
    process.exit(0);
  });
}
