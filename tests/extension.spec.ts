import {
  test,
  expect,
  chromium,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { createServer, type Server } from "node:http";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** 实际加载构建插件，页面与后台都走真实 Chrome API，避免模拟持久化行为。 */
let context: BrowserContext;
let options: Page;
let extensionUrl: string;
let profile: string;
let server: Server;
let origin: string;
let extensionPath: string;
/** 页面脚本错误单独收集，不能只依据地址变化判断 UI 正常。 */
const pageErrors: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({}, testInfo) => {
  server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<!doctype html><title>替换测试页面</title><h1>测试站点</h1>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("测试服务启动失败");
  origin = `http://127.0.0.1:${address.port}`;
  profile = await mkdtemp(path.join(tmpdir(), "replace-url-test-"));
  extensionPath = await mkdtemp(path.join(tmpdir(), "replace-url-build-"));
  await cp(
    path.resolve(testInfo.project.metadata.extensionBuild),
    extensionPath,
    {
      recursive: true,
    },
  );
  // 无头 Chrome 无法点击系统级授权确认；仅给测试副本预授本机测试站点。
  // 生产 manifest 保持 optional_host_permissions，不改变正式安装行为。
  const manifestPath = path.join(extensionPath, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  manifest.host_permissions = [
    ...(manifest.host_permissions ?? []),
    "http://127.0.0.1/*",
    "https://127.0.0.1/*",
    "http://localhost/*",
  ];
  await writeFile(manifestPath, JSON.stringify(manifest));
  context = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  // 新版 Chrome 不再接受 load-extension 命令行参数，使用官方 CDP 测试加载入口。
  const cdp = await context.browser()!.newBrowserCDPSession();
  const extension = await cdp.send("Extensions.loadUnpacked", {
    path: extensionPath,
  });
  extensionUrl = `chrome-extension://${extension.id}`;
  options = await context.newPage();
  options.on("pageerror", (error) => pageErrors.push(error.message));
  await options.goto(`${extensionUrl}/options.html`);
});

test.afterAll(async () => {
  await context?.close();
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  if (profile) await rm(profile, { recursive: true, force: true });
  if (extensionPath) await rm(extensionPath, { recursive: true, force: true });
});

test("保存两个替换、默认第一项、切换后刷新仍保留选择", async () => {
  for (const [name, search, replacement] of [
    ["规则一", "aaa", "bbb"],
    ["规则二", "11", "222"],
  ] as const) {
    await options
      .getByRole("button", { name: "新增规则", exact: true })
      .click();
    await options.getByLabel("规则名称", { exact: true }).fill(name);
    await options.getByLabel("查找内容", { exact: true }).fill(search);
    await options.getByLabel("替换内容", { exact: true }).fill(replacement);
    await options.getByLabel("站点主机名", { exact: true }).fill("127.0.0.1");
    await options
      .getByRole("button", { name: "保存规则", exact: true })
      .click();
    await expect(options.getByRole("dialog")).toHaveCount(0);
  }
  await expect(
    options.locator('[data-testid="rule-row"]').first(),
  ).toHaveAttribute("data-selected", "true");
  await options
    .getByRole("button", { name: "选用规则二", exact: true })
    .click();
  await options.reload();
  await expect(
    options.locator('[data-testid="rule-row"]').nth(1),
  ).toHaveAttribute("data-selected", "true");
  await options.screenshot({
    path: "test-results/options.png",
    fullPage: true,
    animations: "disabled",
  });
});

test("当前规则在实际导航与 SPA 地址变化中生效，未选中项不运行", async () => {
  // 这里使用测试副本预授权，所有检测和导航仍运行真实 Chrome API。
  const page = await context.newPage();
  await page.goto(`${origin}/aaa/11`);
  await expect(page).toHaveURL(`${origin}/aaa/222`);
  await page.evaluate(() => history.pushState({}, "", "/aaa/11?spa=1"));
  await expect(page).toHaveURL(`${origin}/aaa/222?spa=1`);
  await page.close();
});

test("正则预览支持捕获组，灾难正则超时后页面仍响应", async () => {
  await options.getByRole("button", { name: "新增规则", exact: true }).click();
  await options.getByLabel("规则名称", { exact: true }).fill("正则测试");
  await options
    .locator(".el-select__wrapper")
    .filter({
      has: options.getByRole("combobox", { name: "替换类型", exact: true }),
    })
    .click();
  await options
    .getByRole("option", { name: "正则表达式", exact: true })
    .click();
  await options.getByLabel("站点主机名", { exact: true }).fill("example.com");
  await options
    .getByLabel("查找内容", { exact: true })
    .fill("^https://example\\.com/article/(\\d+)$");
  await options
    .getByLabel("替换内容", { exact: true })
    .fill("https://example.com/posts/$1");
  const dialog = options.getByRole("dialog");
  await dialog
    .getByLabel("测试 URL", { exact: true })
    .fill("https://example.com/article/123");
  await dialog.getByRole("button", { name: "测试替换", exact: true }).click();
  await expect(dialog.getByTestId("test-target")).toHaveText(
    "https://example.com/posts/123",
  );
  await options.getByLabel("查找内容", { exact: true }).fill("(a+)+$");
  await dialog
    .getByLabel("测试 URL", { exact: true })
    .fill(`https://example.com/${"a".repeat(100)}!`);
  await dialog.getByRole("button", { name: "测试替换", exact: true }).click();
  await expect(dialog.getByTestId("test-message")).toContainText("超时");
  await expect(
    options.getByRole("button", { name: "保存规则", exact: true }),
  ).toBeEnabled();
  await options.getByRole("button", { name: "取消", exact: true }).click();
  await options.getByRole("button", { name: "放弃修改", exact: true }).click();
});

test("百度长 URL 只替换 wd 参数，保留其他编码与查询参数", async () => {
  // 这条真实输入同时覆盖百分号编码、多个参数与捕获组，Worker 加载失败必须使断言失败。
  const source =
    "https://www.baidu.com/s?ie=utf-8&f=8&rsv_bp=1&rsv_idx=1&tn=baidu&wd=%E6%90%9C%E7%B4%A2&fenlei=256&rsv_pq=0xbeef7320006b39a3&rsv_t=3176411yYP2VgfTLYQ47myqPrQcsA6YGkSVnAZdw7Wch2GqHLWaT2aNAQdAA&rqlang=en&rsv_enter=1&rsv_dl=tb_enter&rsv_sug3=13&rsv_sug1=8&rsv_sug7=100&rsv_btype=i&prefixsug=%25E6%2590%259C%25E7%25B4%25A2&rsp=7&inputT=2415&rsv_sug4=11632";
  await options.getByRole("button", { name: "新增规则", exact: true }).click();
  await options.getByLabel("规则名称", { exact: true }).fill("百度关键词替换");
  await options
    .locator(".el-select__wrapper")
    .filter({
      has: options.getByRole("combobox", { name: "替换类型", exact: true }),
    })
    .click();
  await options
    .getByRole("option", { name: "正则表达式", exact: true })
    .click();
  await options.getByLabel("站点主机名", { exact: true }).fill("www.baidu.com");
  await options.getByLabel("查找内容", { exact: true }).fill("([?&]wd=)[^&#]*");
  await options
    .getByLabel("替换内容", { exact: true })
    .fill("$1%E6%B5%8B%E8%AF%95");
  const dialog = options.getByRole("dialog");
  await dialog.getByLabel("测试 URL", { exact: true }).fill(source);
  // 保留安全策略错误，回归失败时能区分表达式不匹配与 Worker 资源无法加载。
  const errors: string[] = [];
  const captureError = (message: import("@playwright/test").ConsoleMessage) => {
    if (message.type() === "error") errors.push(message.text());
  };
  options.on("console", captureError);
  try {
    await dialog.getByRole("button", { name: "测试替换", exact: true }).click();
    await expect(dialog.getByTestId("test-target")).toHaveText(
      source.replace("wd=%E6%90%9C%E7%B4%A2&", "wd=%E6%B5%8B%E8%AF%95&"),
    );
    expect(errors).toEqual([]);
  } finally {
    options.off("console", captureError);
    if (errors.length) console.error(errors.join("\n"));
  }
  await options.getByRole("button", { name: "取消", exact: true }).click();
  await options.getByRole("button", { name: "放弃修改", exact: true }).click();
});

/** 后续场景在 UI CRUD 已验证后，直接发送同一公开消息命令以聚焦运行行为。 */
async function configure(changes: Record<string, unknown>): Promise<void> {
  const reply = await options.evaluate(async (patch) => {
    const api = (globalThis as any).chrome;
    const snapshot = await api.runtime.sendMessage({
      target: "background",
      type: "snapshot",
    });
    const current = snapshot.data.config.rules.find(
      (rule: any) => rule.id === snapshot.data.config.selectedRuleId,
    );
    return api.runtime.sendMessage({
      target: "background",
      type: "command",
      command: {
        type: "save-rule",
        rule: { ...current, ...patch, pausedReason: undefined },
      },
    });
  }, changes);
  expect(reply.ok).toBe(true);
}

test("后台 offscreen 正则自动跳转并在超时时暂停选中规则", async () => {
  await configure({
    kind: "regex",
    search: "^http://127\\.0\\.0\\.1:(\\d+)/source/(\\d+)$",
    replacement: "http://127.0.0.1:$1/target/$2",
    flags: "",
  });
  const page = await context.newPage();
  await page.goto(`${origin}/source/42`);
  await expect(page).toHaveURL(`${origin}/target/42`);
  await configure({ search: "(a+)+$", replacement: "done" });
  await page.goto(`${origin}/${"a".repeat(100)}!`);
  await expect
    .poll(async () =>
      options.evaluate(async () => {
        const reply = await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        });
        return reply.data.config.rules.find(
          (rule: any) => rule.id === reply.data.config.selectedRuleId,
        ).pausedReason;
      }),
    )
    .toContain("超时");
  await page.close();
});

test("hash-only 替换重新加载文档，普通导航无额外刷新", async () => {
  await configure({
    kind: "text",
    search: "#old",
    replacement: "#new",
    flags: "",
  });
  const page = await context.newPage();
  await page.goto(`${origin}/hash`);
  await page.evaluate(() => {
    (window as any).unsavedMarker = true;
    location.hash = "old";
  });
  await expect(page).toHaveURL(`${origin}/hash#new`);
  // 补刷会销毁旧文档的执行上下文，整个断言一并重试，直到新文档中临时标记消失。
  await expect(async () => {
    expect(
      await page.evaluate(() => (window as any).unsavedMarker),
    ).toBeUndefined();
  }).toPass({ timeout: 8000 });
  await page.close();
});

test("站点暂停、次数保护和弹窗状态可用", async () => {
  await configure({
    kind: "regex",
    search: "/chain(?:/x)*$",
    replacement: "$&/x",
    flags: "",
  });
  const page = await context.newPage();
  await page.goto(`${origin}/chain`);
  await expect(page).toHaveURL(`${origin}/chain/x/x/x`);
  await expect
    .poll(async () =>
      options.evaluate(async () => {
        const reply = await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        });
        return reply.data.session.records.some(
          (record: any) => record.status === "protected",
        );
      }),
    )
    .toBe(true);
  await options.evaluate(() =>
    (globalThis as any).chrome.runtime.sendMessage({
      target: "background",
      type: "pause-host",
      host: "127.0.0.1",
      paused: true,
    }),
  );
  await options.getByLabel("测试 URL", { exact: true }).fill(`${origin}/chain`);
  await expect(
    options.getByText("当前测试站点已暂停。 可以预览，当前不会自动执行。"),
  ).toBeVisible();
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 420, height: 700 });
  popup.on("pageerror", (error) => pageErrors.push(error.message));
  await popup.goto(`${extensionUrl}/popup.html`);
  await expect(
    popup.getByText("当前使用的规则", { exact: true }),
  ).toBeVisible();
  await expect(popup.getByRole("button", { name: "管理规则 →" })).toBeVisible();
  await popup.screenshot({
    path: "test-results/popup.png",
    fullPage: true,
    animations: "disabled",
  });
  await popup.close();
  await page.close();
  expect(pageErrors).toEqual([]);
});

test("浏览器重启恢复选中项，重命名排序保持身份，删除选中项回退第一项", async () => {
  const before = await options.evaluate(
    async () =>
      (
        await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        })
      ).data,
  );
  expect(before.config.rules[1].id).toBe(before.config.selectedRuleId);
  await context.close();
  context = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--enable-unsafe-extension-debugging"],
  });
  const cdp = await context.browser()!.newBrowserCDPSession();
  const extension = await cdp.send("Extensions.loadUnpacked", {
    path: extensionPath,
  });
  extensionUrl = `chrome-extension://${extension.id}`;
  options = await context.newPage();
  options.on("pageerror", (error) => pageErrors.push(error.message));
  await options.goto(`${extensionUrl}/options.html`);
  await expect(
    options.locator('[data-testid="rule-row"]').nth(1),
  ).toHaveAttribute("data-selected", "true");
  const after = await options.evaluate(
    async () =>
      (
        await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        })
      ).data,
  );
  expect(after.config.selectedRuleId).toBe(before.config.selectedRuleId);
  expect(after.session.pausedHosts).toEqual([]);
  expect(after.session.records).toEqual([]);
  await options
    .locator('[data-selected="true"]')
    .getByRole("button", { name: "编辑", exact: true })
    .click();
  await options.getByLabel("规则名称", { exact: true }).fill("已重命名的规则");
  await options.getByRole("button", { name: "保存规则", exact: true }).click();
  await expect(options.getByRole("dialog")).toHaveCount(0);
  await options.getByRole("button", { name: "上移已重命名的规则" }).click();
  await expect(
    options.locator('[data-testid="rule-row"]').first(),
  ).toHaveAttribute("data-selected", "true");
  await options.getByRole("button", { name: "删除已重命名的规则" }).click();
  await options.getByRole("button", { name: "确认删除", exact: true }).click();
  await expect(options.locator('[data-testid="rule-row"]')).toHaveCount(1);
  await expect(
    options.locator('[data-testid="rule-row"]').first(),
  ).toHaveAttribute("data-selected", "true");
  expect(pageErrors).toEqual([]);
});

test("导出全部或勾选规则，并将所选规则追加导入", async () => {
  await options.getByRole("button", { name: "新增规则", exact: true }).click();
  await options.getByLabel("规则名称", { exact: true }).fill("已有规则");
  await options.getByLabel("查找内容", { exact: true }).fill("aaa");
  await options.getByLabel("替换内容", { exact: true }).fill("bbb");
  await options.getByLabel("站点主机名", { exact: true }).fill("example.com");
  await options.getByRole("button", { name: "保存规则", exact: true }).click();

  await options.getByRole("button", { name: "新增规则", exact: true }).click();
  await options
    .getByLabel("规则名称", { exact: true })
    .fill("跨浏览器迁移规则");
  await options.getByLabel("查找内容", { exact: true }).fill("11");
  await options.getByLabel("替换内容", { exact: true }).fill("222");
  await options.getByLabel("站点主机名", { exact: true }).fill("example.com");
  await options.getByRole("button", { name: "保存规则", exact: true }).click();

  const baseline = await options.evaluate(
    async () =>
      (
        await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        })
      ).data.config,
  );
  const allDownload = options.waitForEvent("download");
  await options.getByRole("button", { name: "导出全部", exact: true }).click();
  const allFile = await allDownload;
  const allPath = path.join(profile, "all-rules.json");
  await allFile.saveAs(allPath);
  expect(JSON.parse(await readFile(allPath, "utf8")).rules).toHaveLength(
    baseline.rules.length,
  );

  await options.getByRole("button", { name: "选择导出", exact: true }).click();
  await options
    .locator(".el-table__row")
    .filter({ hasText: "跨浏览器迁移规则" })
    .locator(".el-checkbox__inner")
    .click();
  const selectedDownload = options.waitForEvent("download");
  await options
    .getByRole("button", { name: "导出所选（1）", exact: true })
    .click();
  const selectedFile = await selectedDownload;
  const selectedPath = path.join(profile, "selected-rule.json");
  await selectedFile.saveAs(selectedPath);
  const bundle = JSON.parse(await readFile(selectedPath, "utf8"));
  expect(bundle.rules).toHaveLength(1);
  expect(bundle.rules[0].name).toBe("跨浏览器迁移规则");

  await options.getByTestId("rule-import-input").setInputFiles(selectedPath);
  await expect(options.locator('[data-testid="rule-row"]')).toHaveCount(
    baseline.rules.length + 1,
  );
  const after = await options.evaluate(
    async () =>
      (
        await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        })
      ).data.config,
  );
  expect(after.selectedRuleId).toBe(baseline.selectedRuleId);
  expect(after.rules.at(-1).name).toBe("跨浏览器迁移规则");
  expect(after.rules.at(-1).id).not.toBe(bundle.rules[0].id);
});

test("多条和全部规则跨站点生效，优先级、空选择及弹窗状态持久化", async () => {
  // 独立准备两站点和一个低优先级冲突项，可单独运行本场景。
  await options.evaluate(async () => {
    const api = (globalThis as any).chrome;
    const snapshot = await api.runtime.sendMessage({
      target: "background",
      type: "snapshot",
    });
    for (const rule of snapshot.data.config.rules) {
      await api.runtime.sendMessage({
        target: "background",
        type: "command",
        command: { type: "delete-rule", id: rule.id },
      });
    }
    for (const [id, host, replacement] of [
      ["site-a", "127.0.0.1", "/first"],
      ["site-b", "localhost", "/second"],
      ["lower", "127.0.0.1", "/lower"],
    ]) {
      await api.runtime.sendMessage({
        target: "background",
        type: "command",
        command: {
          type: "save-rule",
          rule: {
            id,
            name: id,
            kind: "text",
            enabled: true,
            search: "/source",
            replacement,
            flags: "",
            scope: "hosts",
            hosts: [host],
            replaceAll: false,
            createdAt: 1,
            updatedAt: 1,
          },
        },
      });
    }
    for (const host of ["localhost", "127.0.0.1"]) {
      await api.runtime.sendMessage({
        target: "background",
        type: "pause-host",
        host,
        paused: false,
      });
    }
  });
  await options
    .locator(".el-radio-button__inner")
    .filter({ hasText: /^多条规则$/ })
    .click();
  for (const name of ["site-a", "site-b"]) {
    const checkbox = options.getByLabel(`参与执行${name}`, { exact: true });
    if (!(await checkbox.isChecked()))
      await options
        .getByTestId("rule-row")
        .filter({
          has: options.locator("strong").getByText(name, { exact: true }),
        })
        .locator(".el-checkbox__inner")
        .click();
    await expect(checkbox).toBeChecked();
  }
  await options.reload();
  await expect(
    options.getByRole("radio", { name: "多条规则", exact: true }),
  ).toBeChecked();
  await expect(
    options.getByLabel("参与执行site-b", { exact: true }),
  ).toBeChecked();
  const siteB = origin.replace("127.0.0.1", "localhost");
  const pageA = await context.newPage();
  const pageB = await context.newPage();
  await pageA.goto(`${origin}/source`);
  await expect(pageA).toHaveURL(`${origin}/first`);
  await pageB.goto(`${siteB}/source`);
  await expect(pageB).toHaveURL(`${siteB}/second`);
  await pageA.close();
  await pageB.close();

  // 全部模式包括未勾选项；重排后的预览和实际导航必须选择同一条规则。
  await options
    .locator(".el-radio-button__inner")
    .filter({ hasText: /^全部规则$/ })
    .click();
  await options.getByRole("button", { name: "上移lower", exact: true }).click();
  await options.getByRole("button", { name: "上移lower", exact: true }).click();
  await options
    .getByLabel("测试 URL", { exact: true })
    .fill(`${origin}/source`);
  await options.getByRole("button", { name: "测试替换", exact: true }).click();
  await expect(options.getByTestId("test-target")).toHaveText(
    `${origin}/lower`,
  );
  await expect(options.getByTestId("matched-rule")).toHaveText(
    "命中规则：lower",
  );
  const priorityPage = await context.newPage();
  await priorityPage.goto(`${origin}/source`);
  await expect(priorityPage).toHaveURL(`${origin}/lower`);
  await priorityPage.close();

  await options
    .locator(".el-radio-button__inner")
    .filter({ hasText: /^多条规则$/ })
    .click();
  for (const name of ["site-a", "site-b"]) {
    const checkbox = options.getByLabel(`参与执行${name}`, { exact: true });
    await options
      .getByTestId("rule-row")
      .filter({
        has: options.locator("strong").getByText(name, { exact: true }),
      })
      .locator(".el-checkbox__inner")
      .click();
    await expect(checkbox).not.toBeChecked();
  }
  await options.reload();
  await expect(options.locator('[data-selected="true"]')).toHaveCount(0);
  const noRule = await context.newPage();
  await noRule.goto(`${origin}/source`);
  const popup = await context.newPage();
  await popup.goto(`${extensionUrl}/popup.html`);
  // 在普通网页保持活动状态时验证空多选，避免内部页面本身不可执行导致断言失真。
  await noRule.bringToFront();
  await expect(
    popup.getByRole("radio", { name: "多条规则", exact: true }),
  ).toBeChecked();
  await expect(
    popup.getByText("请先选择参与执行的规则", { exact: true }),
  ).toBeVisible();
  await expect(
    popup.getByRole("button", { name: "对当前页面执行一次", exact: true }),
  ).toBeDisabled();
  await expect(noRule).toHaveURL(`${origin}/source`);
  await popup.setViewportSize({ width: 420, height: 850 });
  await popup.screenshot({
    path: "test-results/multi-rules-popup.png",
    fullPage: true,
    animations: "disabled",
  });
  await popup.close();
  await noRule.close();
  await options
    .locator(".el-radio-button__inner")
    .filter({ hasText: /^全部规则$/ })
    .click();
  await expect(
    options.getByRole("radio", { name: "全部规则", exact: true }),
  ).toBeChecked();
  await options.screenshot({
    path: "test-results/multi-rules.png",
    fullPage: true,
    animations: "disabled",
  });
  expect(pageErrors).toEqual([]);
});

test("全部模式跳过灾难正则，暂停超时项并执行后续正常规则", async () => {
  await options.evaluate(async () => {
    const api = (globalThis as any).chrome;
    const snapshot = await api.runtime.sendMessage({
      target: "background",
      type: "snapshot",
    });
    for (const rule of snapshot.data.config.rules)
      await api.runtime.sendMessage({
        target: "background",
        type: "command",
        command: { type: "delete-rule", id: rule.id },
      });
    for (const [id, kind, search, replacement] of [
      ["slow", "regex", "(a+)+$", "bad"],
      ["safe", "text", "!", "?done=1"],
    ]) {
      await api.runtime.sendMessage({
        target: "background",
        type: "command",
        command: {
          type: "save-rule",
          rule: {
            id,
            kind,
            search,
            replacement,
            name: id,
            enabled: true,
            flags: "",
            scope: "hosts",
            hosts: ["127.0.0.1"],
            replaceAll: false,
            createdAt: 1,
            updatedAt: 1,
          },
        },
      });
    }
    await api.runtime.sendMessage({
      target: "background",
      type: "pause-host",
      host: "127.0.0.1",
      paused: false,
    });
    await api.runtime.sendMessage({
      target: "background",
      type: "command",
      command: { type: "set-execution-mode", mode: "all" },
    });
  });
  const page = await context.newPage();
  const sourcePath = "a".repeat(100);
  await page.goto(`${origin}/${sourcePath}!`);
  await expect(page).toHaveURL(`${origin}/${sourcePath}?done=1`);
  const config = await options.evaluate(
    async () =>
      (
        await (globalThis as any).chrome.runtime.sendMessage({
          target: "background",
          type: "snapshot",
        })
      ).data.config,
  );
  expect(config.rules[0].pausedReason).toContain("超时");
  expect(config.rules[1].pausedReason).toBeUndefined();
  await page.close();
});
