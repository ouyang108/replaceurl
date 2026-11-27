import { beforeEach, expect, it, vi } from "vitest";

/** 仅替代 Chrome I/O，在指定 await 边界模拟用户切换，实际执行器与存储队列均不替换。 */
const io = vi.hoisted(() => ({
  local: {} as Record<string, any>,
  session: {} as Record<string, any>,
  url: "https://example.com/aaa",
  navigations: [] as string[],
  permissionQueries: 0,
  changeOnSession: false,
  changeOnPermission: false,
  failNavigation: false,
  tabQueries: 0,
  onFinalTabGet: undefined as undefined | (() => Promise<void>),
}));
vi.mock("wxt/browser", () => ({
  browser: {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: structuredClone(io.local[key]) }),
        set: async (data: Record<string, unknown>) => {
          Object.assign(io.local, structuredClone(data));
        },
      },
      session: {
        get: async (key: string) => ({
          [key]: structuredClone(io.session[key]),
        }),
        set: async (data: Record<string, unknown>) => {
          Object.assign(io.session, structuredClone(data));
          if (io.changeOnSession) {
            io.changeOnSession = false;
            io.local["replace-url.config.v1"].revision++;
          }
        },
      },
    },
    tabs: {
      get: async () => {
        io.tabQueries++;
        if (io.tabQueries === 2 && io.onFinalTabGet) await io.onFinalTabGet();
        return { id: 1, url: io.url };
      },
      update: async (_id: number, changes: { url: string }) => {
        if (io.failNavigation) throw new Error("标签页已关闭");
        io.navigations.push(changes.url);
        io.url = changes.url;
        return { id: 1, url: io.url };
      },
      reload: async () => undefined,
    },
    permissions: {
      contains: async () => {
        io.permissionQueries++;
        if (io.changeOnPermission && io.permissionQueries === 2)
          io.local["replace-url.config.v1"].revision++;
        return true;
      },
    },
  },
}));

beforeEach(async () => {
  vi.resetModules();
  io.local = {};
  io.session = {};
  io.url = "https://example.com/aaa";
  io.navigations = [];
  io.permissionQueries = 0;
  io.changeOnPermission = false;
  io.changeOnSession = false;
  io.failNavigation = false;
  io.tabQueries = 0;
  io.onFinalTabGet = undefined;
  const { initializeConfig, mutateConfig } =
    await import("../src/platform/config-store");
  const { newRule } = await import("../src/domain/rules");
  await initializeConfig();
  await mutateConfig({
    type: "save-rule",
    rule: {
      ...newRule("example.com"),
      name: "测试",
      search: "aaa",
      replacement: "bbb",
    },
  });
});

it("候选导航写入期间切换配置，不应污染循环链", async () => {
  const { scheduleNavigation } = await import("../src/background/processor");
  io.changeOnSession = true;
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual([]);
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual(["https://example.com/bbb"]);
});

it("最终授权等待期间配置失效，旧目标不能导航", async () => {
  const { scheduleNavigation } = await import("../src/background/processor");
  io.changeOnPermission = true;
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual([]);
});

it("导航 API 失败不占用访问链，下次可以重新尝试", async () => {
  const { scheduleNavigation } = await import("../src/background/processor");
  io.failNavigation = true;
  await scheduleNavigation(1, io.url, Promise.resolve());
  io.failNavigation = false;
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual(["https://example.com/bbb"]);
});

it("最终标签页查询较慢时切换配置，不能使用先返回的旧配置快照", async () => {
  const { scheduleNavigation } = await import("../src/background/processor");
  const { mutateConfig } = await import("../src/platform/config-store");
  io.onFinalTabGet = async () => {
    await Promise.resolve();
    await mutateConfig({ type: "set-enabled", enabled: false });
  };
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual([]);
});

it("全部模式匹配其他网站规则并按优先级只导航一次", async () => {
  const { mutateConfig, readConfig } =
    await import("../src/platform/config-store");
  const { newRule } = await import("../src/domain/rules");
  const { scheduleNavigation } = await import("../src/background/processor");
  const first = (await readConfig()).selectedRuleId;
  for (const [id, replacement] of [
    ["other", "first"],
    ["lower", "second"],
  ]) {
    await mutateConfig({
      type: "save-rule",
      rule: {
        ...newRule("other.test"),
        id: id!,
        name: id!,
        search: "aaa",
        replacement: replacement!,
      },
    });
  }
  await mutateConfig({ type: "set-execution-mode", mode: "all" });
  io.url = "https://other.test/aaa";
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual(["https://other.test/first"]);
  expect((await readConfig()).selectedRuleId).toBe(first);
});

it("多选计算后取消勾选，旧结果不能导航且不留下循环预留", async () => {
  const { mutateConfig, readConfig } =
    await import("../src/platform/config-store");
  const { scheduleNavigation } = await import("../src/background/processor");
  const id = (await readConfig()).selectedRuleId!;
  await mutateConfig({ type: "set-execution-mode", mode: "multiple" });
  await mutateConfig({ type: "select-rules", ids: [id] });
  // 最终标签页查询与取消勾选交错，模拟用户在导航前改变参与项。
  io.onFinalTabGet = async () => {
    await mutateConfig({ type: "set-rule-participation", id, selected: false });
  };
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual([]);
  await mutateConfig({ type: "set-rule-participation", id, selected: true });
  await scheduleNavigation(1, io.url, Promise.resolve());
  expect(io.navigations).toEqual(["https://example.com/bbb"]);
});
