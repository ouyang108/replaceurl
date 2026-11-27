/** 用户可配置的四种替换方式。 */
export type RuleKind = "hostname" | "prefix" | "text" | "regex";

/** 单条、指定多条或全部规则；列表顺序始终是匹配优先级。 */
export type ExecutionMode = "single" | "multiple" | "all";

/** 一条独立替换配置；ID 是持久化选择依据，名称和排序不影响身份。 */
export interface Rule {
  /** 稳定唯一标识。 */
  id: string;
  /** 用户可读名称。 */
  name: string;
  /** 单项开关，与是否选中相互独立。 */
  enabled: boolean;
  /** 处理模式。 */
  kind: RuleKind;
  /** 查找字符串、主机名、前缀或无分隔符的正则。 */
  search: string;
  /** 替换文本，只有正则模式解释捕获组。 */
  replacement: string;
  /** 精确站点范围或所有已授权站点。 */
  scope: "hosts" | "all";
  /** 精确主机名或 *.example.com，子域通配不包含根域。 */
  hosts: string[];
  /** 正则标志，仅支持 g、i。 */
  flags: string;
  /** 普通文本是否替换全部。 */
  replaceAll: boolean;
  /** 正则超时后的持久化暂停原因。 */
  pausedReason?: string;
  /** 创建时间戳。 */
  createdAt: number;
  /** 最后修改时间戳。 */
  updatedAt: number;
}

/** 一次完整写入的本地配置快照。 */
export interface Config {
  /** 数据格式版本，不支持的未来版本禁止覆盖。 */
  schemaVersion: 1;
  /** 后台每次成功提交递增，用于丢弃过时任务。 */
  revision: number;
  /** 全局运行开关。 */
  enabled: boolean;
  /** 用户排序的规则列表。 */
  rules: Rule[];
  /** 当前唯一选中项，空列表为 null。 */
  selectedRuleId: string | null;
  /** 运行模式；旧快照恢复为 single，避免升级后突然启用其他规则。 */
  executionMode: ExecutionMode;
  /** 多条模式的稳定规则 ID 集合，空数组表示不执行任何规则。 */
  selectedRuleIds: string[];
}

/** 页面提交意图，由后台串行读取最新配置后应用，避免旧页面覆盖其他编辑。 */
export type ConfigCommand =
  | { type: "set-execution-mode"; mode: ExecutionMode }
  | { type: "select-rules"; ids: string[] }
  | { type: "set-rule-participation"; id: string; selected: boolean }
  | { type: "pause-rules"; rules: { id: string; reason: string }[] }
  | { type: "save-rule"; rule: Rule }
  | { type: "import-rules"; rules: Rule[] }
  | { type: "delete-rule"; id: string }
  | { type: "select-rule"; id: string }
  | { type: "move-rule"; id: string; direction: -1 | 1 }
  | { type: "toggle-rule"; id: string; enabled: boolean }
  | { type: "set-enabled"; enabled: boolean }
  | { type: "pause-rule"; id: string; reason: string };

/** 正则隔离计算的输入，不携带浏览器对象或可执行代码。 */
export interface RegexRequest {
  /** 原始完整 URL。 */
  source: string;
  /** 正则源码。 */
  pattern: string;
  /** 允许的标志。 */
  flags: string;
  /** JS 原生替换模板。 */
  replacement: string;
}

/** 正则运算结果。 */
export interface RegexResult {
  /** 是否存在匹配。 */
  matched: boolean;
  /** 替换后文本，尚未做 URL 合法性校验。 */
  target: string;
  /** 首次匹配的编号及命名捕获。 */
  captures: Record<string, string>;
}

/** 调用方注入执行方式：测试可直接执行，页面与后台必须使用隔离执行。 */
export type RegexExecutor = (request: RegexRequest) => Promise<RegexResult>;

/** 一次规则评估，测试预览与真实导航共享同一语义。 */
export interface Evaluation {
  /** 处理结果。 */
  status: "matched" | "no-match" | "unchanged" | "invalid" | "timeout";
  /** 实际输入 URL。 */
  source: string;
  /** 合法且规范化的目标 URL。 */
  target?: string;
  /** 中文诊断。 */
  message: string;
  /** 正则首次匹配的捕获组。 */
  captures?: Record<string, string>;
}

/** 每个标签页独立的会话级循环保护。 */
export interface TabGuard {
  /** 候选导航的预留标识，取消时只能撤销自己写入的保护状态。 */
  reservationId?: string;
  /** 当前跳转链已出现的地址。 */
  visited: string[];
  /** 滚动 10 秒窗口内的自动导航时间。 */
  times: number[];
  /** 最近一次插件导航时间。 */
  lastAutomatic: number;
  /** 保护是否已锁定，需要用户明确恢复。 */
  paused: boolean;
  /** 触发保护原因。 */
  reason?: string;
}

/** 本机会话处理记录，不在磁盘持久存储浏览历史。 */
export interface ExecutionRecord {
  /** 记录唯一标识。 */
  id: string;
  /** 发生时间。 */
  time: number;
  /** 标签页标识。 */
  tabId: number;
  /** 规则标识。 */
  ruleId: string;
  /** 执行时的规则名称，删除规则后仍可诊断。 */
  ruleName: string;
  /** 源地址。 */
  source: string;
  /** 目标地址。 */
  target?: string;
  /** 处理结果。 */
  status: string;
  /** 中文说明。 */
  message: string;
}

/** 工作线程休眠后仍保留、浏览器退出后自动清除的状态。 */
export interface SessionState {
  /** 片段导航确认后再刷新一次，跨后台休眠保留待执行标记。 */
  hashReloads?: Record<
    string,
    { target: string; revision: number; expires: number }
  >;
  /** 精确主机名临时暂停列表。 */
  pausedHosts: string[];
  /** 按标签页 ID 索引的保护状态。 */
  guards: Record<string, TabGuard>;
  /** 最新在前、最多 100 条的结果记录。 */
  records: ExecutionRecord[];
}
