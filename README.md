# Replace URL · Chrome 地址替换插件

使用 WXT、Vue 3、TypeScript 和 Element Plus 开发。支持保存多条替换配置，选择一项自动执行，首次默认第一项；用户选择保存在本机，浏览器重启后继续保留。

## 安装

1. 在项目目录执行 `pnpm install`、`pnpm build`。
2. 在 Chrome 地址栏打开 `chrome://extensions/`，开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”，选择本项目的 `.output/chrome-mv3` 文件夹。
4. 固定插件图标，点击弹窗中的“管理规则”，新增并保存替换配置。
5. 点击规则旁的“授权站点”，在 Chrome 提示中允许访问对应源网站。
6. 访问满足规则的地址，插件会在当前标签页加载替换后的 URL。

修改代码并重新构建后，在扩展管理页面点击刷新按钮。`pnpm zip` 可生成 `.output/replace-url-1.0.0-chrome.zip`；分发时先解压，再按以上步骤加载。

## 使用示例

保存两条“普通文本”规则，并分别填写作用范围 `example.com`：

| 名称   | 查找 | 替换 |
| ------ | ---- | ---- |
| 规则一 | aaa  | bbb  |
| 规则二 | 11   | 222  |

首次选中规则一，`https://example.com/aaa/11` 会变为 `https://example.com/bbb/11`。
选用规则二后，同一个原地址变为 `https://example.com/aaa/222`，重新打开插件或重启浏览器仍保留规则二。

一次只执行当前选择，不会把未选中规则串联运行。切换规则不会自动修改已打开的页面，可以从弹窗点击“对当前页面执行一次”。排序和重命名不改变选择，删除选中规则后选择剩余第一项。

管理页支持将全部规则或勾选的规则导出为版本化 JSON，也可以在另一台浏览器安装后导入。导入会追加到现有列表、保留当前选中规则并为导入项生成新 ID；最多 100 条。站点访问授权由浏览器管理，不包含在文件中，迁移后需要在新浏览器重新授权。

## 四种模式

- **域名替换**：仅修改主机名，保留协议、端口、路径、参数和片段。
- **地址前缀**：按字面匹配完整 URL 开头，并拼接剩余部分。
- **普通文本**：替换首次或全部匹配；`$1`、`$&` 等作为普通文字插入。
- **正则表达式**：JavaScript 语法，单独选择 `g`、`i` 标志；支持 `$1` 和 `$<name>` 等原生捕获组替换。

正则示例：表达式 `^https://old\.example\.com/article/(\d+)$`，替换内容 `https://new.example.com/posts/$1`，作用范围 `old.example.com`。

正则在独立 Worker 中运行，100ms 运算超时后终止；后台通过 offscreen 页面调用，超时规则暂停，修改后可重新启用。

百度关键词示例：类型选“正则表达式”，查找 `([?&]wd=)[^&#]*`，替换 `$1%E6%B5%8B%E8%AF%95`，主机名填 `www.baidu.com`，不勾选标志。该规则把 `wd` 改为“测试”的 URL 编码，并保留其他参数。

## 权限和数据

安装时不强制申请所有网站权限，站点授权由用户点击后申请。精确主机名不包含子域，`*.example.com` 仅匹配子域，不包括根域。主机名不包含协议、端口和路径。

配置、规则顺序及 `selectedRuleId` 保存于 `chrome.storage.local`。站点临时暂停、标签页保护和最近 100 条记录保存于 `chrome.storage.session`，浏览器退出后清除。规则与 URL 不上传服务端。

## 功能边界

- 仅处理 HTTP/HTTPS 顶层页面，支持 History API、hash、刷新和前进后退。
- 普通 URL 替换导航一次；仅修改 hash 时，在片段导航确认后补一次文档加载。
- 原站点可能先收到请求或短暂显示，插件不承诺请求发出前拦截。
- 不修改网页中的链接、API 请求、请求头、请求体或响应。
- 自动导航可能丢失页面未保存内容，不迁移表单提交状态。
- 同一跳转链中的重复目标，或 10 秒内拟执行第 4 次自动导航，会暂停此标签页；可在弹窗恢复。
- 最低 Chrome 116（offscreen API 要求）；实际验证环境见 `docs/验证记录.md`。其他浏览器及无痕模式不在首版验证范围。

## 开发与验证

```powershell
pnpm dev          # WXT 开发模式
pnpm test         # 领域、存储、导航竞态测试
pnpm compile      # Vue / TypeScript 类型检查
pnpm build        # Chrome MV3 生产构建
pnpm test:e2e     # 加载真实插件的 Chrome 集成测试
pnpm zip          # 构建并打包
```

端到端测试需要本机安装 Chrome。测试使用独立临时浏览器配置和扩展副本，通过 Chrome 的扩展调试接口加载；仅测试副本为 `127.0.0.1` 预授站点权限以跳过系统授权对话框，生产产物仍使用按需授权。不会操作用户日常浏览器的配置或规则。

`pnpm test:e2e` 同时验证生产构建与开发模式：测试会启动独立 WXT 服务（3187 端口、3188 就绪探针），开发测试产物位于 `.output/e2e-dev/chrome-mv3-dev`，不覆盖日常开发目录。

开发时加载 `.output/chrome-mv3-dev` 并保持 `pnpm dev` 运行。正则 Worker 使用本地 `regex-worker.js`，兼容扩展的 `worker-src 'self'` 策略。若此前出现“正则工作线程加载或执行失败”，更新代码后重启 `pnpm dev`，在扩展管理页重新加载插件，再刷新规则管理页；无需删除已保存规则。

## 文件职责

```text
src/domain/           类型、规则校验与替换、稳定 ID 选择、循环保护
src/platform/         配置/会话存储、消息、权限、串行队列、运行版本
src/background/       消息控制器、导航执行、片段补刷
src/regex/            正则运算、可终止 Worker、offscreen 调用
src/composables/      Vue 状态同步与授权查询
components/           品牌栏、选择器、列表、表单、编辑器、测试器、记录
entrypoints/popup/    插件弹窗
entrypoints/options/  独立规则管理页
entrypoints/offscreen/后台正则隔离页面
tests/                单元/存储/竞态和真实 Chrome 测试
```

主要接口及复杂逻辑含中文注释。开发前的已有文件备份保留于 `.backups/2026-10-22-development`，不进入插件构建产物。


replace-url-1.0.0-chrome.zip 用于chrome插件，直接解压放入扩展管理页即可
replace-url-1.0.0-firefox.zip 用于firefox插件，直接解压放入扩展管理页即可