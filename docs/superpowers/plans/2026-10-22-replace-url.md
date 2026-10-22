# Replace URL 开发计划

**目标：** 实现《产品需求文档 V1.1》定义的 Chrome 插件，保存多条规则、单选执行、默认第一项并持久化。

**架构：** 纯 TypeScript 负责规则校验、替换、选择状态和跳转保护；Chrome 适配层负责配置写入、权限和导航。Vue + Element Plus 拆分弹窗、列表、编辑表单、测试及记录组件。正则在 offscreen 页面创建的独立 Worker 中处理，超时终止。

**技术栈：** WXT、Vue 3、TypeScript、Element Plus、Vitest、Playwright。

**规格：** `docs/产品需求文档.md`。

## 全局约束

- 所有重要接口、字段、函数和复杂逻辑使用中文注释。
- 修改前备份到 `.backups/2026-10-22-development`；当前目录不是 Git 仓库，不创建提交或工作树。
- 自动和手动处理均只执行当前选中规则。保存选择成功后才更新界面状态。
- 默认第一项仅用于首次保存、删除当前项或失效选择恢复，重排不得改变选择。
- 源站点权限按用户操作申请，不安装静态全站内容脚本。
- 已打开页面不因配置切换主动导航；未完成旧任务不得覆盖新选择或新导航。

## 任务 1：领域逻辑与回归测试

文件：`src/domain/{types,rules,config,guard}.ts`、`tests/domain.test.ts`、`vitest.config.ts`。

- [x] 先写失败测试：普通文本 `$1` 字面插入、域名精确边界、正则捕获、非法目标、选中 ID 保留与回退、循环与时间窗口。
- [x] `pnpm test` 确认缺少实现导致失败。
- [x] 定义 `Rule`、`Config`、`Evaluation`、`TabGuard`；实现 `evaluateRule(rule,url,regexExecutor)`、`validateRule(rule)`、`applyCommand(config,command)`、`checkGuard(guard,source,target,now)`。
- [x] 再运行测试，确认预期结果且不调用浏览器 API。

## 任务 2：存储、消息与权限边界

文件：`src/platform/{config-store,session-store,permissions,messages,client}.ts`、`src/background/{controller,processor}.ts`。

- [x] 消息命令由后台串行处理，以完整配置写入 storage.local；失败保留原状态。
- [x] 页面通过 `storage.onChanged` 同步配置；启动恢复稳定 ID 后才能导航。
- [x] session 存储保存暂停、循环窗口和最近 100 条记录，按标签页清理。
- [x] 权限请求只发生在用户点击的页面上下文；范围映射为精确主机或子域名权限。

## 任务 3：正则执行及导航

文件：`src/regex/{evaluate,worker,isolated,offscreen-client}.ts`、`entrypoints/offscreen/*`、`entrypoints/background.ts`。

- [x] 正则工作线程先通知就绪，再开始 100ms 运算计时；启动另有超时保护，结束必定 terminate。
- [x] 后台单例创建 offscreen 页面，经受控消息请求隔离执行；任务超时暂停对应规则并保存。
- [x] 监听顶层 committed/history/hash 事件；当前 URL 与任务版本复核后才更新标签页。
- [x] hash-only 变化导航后仅补充一次必要 reload，普通路径变化不重复刷新。
- [x] 循环状态在导航前持久化，同标签串行、跨标签并行；后台休眠后仍保留保护。

## 任务 4：Element Plus 界面

文件：`src/composables/*`、`components/{AppHeader,RuleSelector,RuleList,RuleEditor,RuleTester,ExecutionLog}.vue`、`entrypoints/{popup,options}/*`、`assets/app.css`。

- [x] 弹窗显示开关、当前规则、当前页状态、执行、站点暂停和标签页恢复入口。
- [x] 管理页面提供列表、排序、开关、删除确认；编辑器提供四种模式、范围授权、未保存离开提示。
- [x] 测试区展示完整原始/目标 URL 与捕获组，预览不改变选择也不导航。
- [x] 所有异步操作有忙碌与中文失败提示，记录默认隐藏参数和片段。

## 任务 5：构建、真实浏览器验证与交付

文件：`tests/extension.spec.ts`、`playwright.config.ts`、`README.md`、`docs/验证记录.md`。

- [x] `pnpm test`、`pnpm compile`、`pnpm build`。
- [x] 在实际加载 unpacked extension 的 Chromium 中验证规则 CRUD、默认第一项、第二项持久化、导航、单页地址变化、循环保护和灾难正则超时。
- [x] 验证 UI 截图和浏览器错误，修复后重跑受影响检查。
- [x] 独立代码审查，处理关键问题；更新安装说明和实际验证范围。
- [x] `pnpm zip` 生成可交付安装包，说明 Chrome 开发者模式安装步骤。

