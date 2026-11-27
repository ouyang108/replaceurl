<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { browser } from "wxt/browser";
import type { Config, Rule, SessionState } from "../src/domain/types";
import { inScope } from "../src/domain/rules";
import {
  evaluateRules,
  participatingRules,
} from "../src/domain/rule-selection";
import { hasSourcePermission } from "../src/platform/permissions";
import { isolatedRegex } from "../src/regex/isolated";
import { privateUrl } from "../src/domain/display";

/** 当前标签页展示及操作，暂停状态来自后台会话，不在组件中私自修改。 */
const props = defineProps<{
  config: Config;
  session: SessionState;
  busy: boolean;
  permissionRevision: number;
}>();
const emit = defineEmits<{
  execute: [tabId: number];
  pause: [host: string, paused: boolean];
  resume: [tabId: number];
  grant: [rule: Rule];
}>();
const tab = ref<{ id?: number; url?: string }>({});
const status = ref("正在读取当前页面…");
const sourceGranted = ref(false);
let generation = 0;
const hostname = computed(() => {
  try {
    return new URL(tab.value.url ?? "").hostname;
  } catch {
    return "";
  }
});
const supported = computed(() => /^https?:\/\//.test(tab.value.url ?? ""));
/** 授权入口选择当前站点范围内的首条可运行规则，不为其他网站误申请权限。 */
const candidates = computed(() =>
  participatingRules(props.config).filter(
    (rule) =>
      rule.enabled && !rule.pausedReason && inScope(rule, hostname.value),
  ),
);
const grantRule = computed(() => candidates.value[0]);
const paused = computed(() =>
  props.session.pausedHosts.includes(hostname.value),
);
const protectedTab = computed(
  () =>
    tab.value.id !== undefined &&
    props.session.guards[String(tab.value.id)]?.paused,
);
const recent = computed(() =>
  props.session.records.find((record) => record.tabId === tab.value.id),
);
const runnable = computed(
  () =>
    supported.value &&
    candidates.value.length > 0 &&
    props.config.enabled &&
    sourceGranted.value &&
    !paused.value &&
    !protectedTab.value &&
    tab.value.id !== undefined,
);

async function load() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  tab.value = tabs[0] ? { id: tabs[0].id, url: tabs[0].url } : {};
}
const updated = (id: number) => {
  if (id === tab.value.id) void load();
};
const activated = () => {
  void load();
};
onMounted(() => {
  void load().catch(() => {
    status.value = "无法读取当前页面。";
  });
  browser.tabs.onUpdated.addListener(updated);
  browser.tabs.onActivated.addListener(activated);
});
onUnmounted(() => {
  browser.tabs.onUpdated.removeListener(updated);
  browser.tabs.onActivated.removeListener(activated);
});

watch(
  () => [tab.value, props.config, props.session, props.permissionRevision],
  async () => {
    const current = ++generation;
    sourceGranted.value = false;
    if (!supported.value) {
      status.value = "当前页面不支持自动替换";
      return;
    }
    if (!props.config.enabled) {
      status.value = "自动替换已全局关闭";
      return;
    }
    if (!participatingRules(props.config).length) {
      status.value = "请先选择参与执行的规则";
      return;
    }
    if (paused.value) {
      status.value = "当前站点已暂停";
      return;
    }
    if (protectedTab.value) {
      status.value = "此标签页已触发跳转保护";
      return;
    }
    if (!candidates.value.length) {
      status.value = "当前站点没有已启用且未暂停的参与规则";
      return;
    }
    try {
      const allowed = await hasSourcePermission(tab.value.url!);
      if (current !== generation) return;
      sourceGranted.value = allowed;
      if (!allowed) {
        status.value = "源网站尚未授权";
        return;
      }
      const evaluation = await evaluateRules(
        props.config,
        tab.value.url!,
        isolatedRegex,
        () => current === generation,
      );
      if (current !== generation) return;
      const { result, rule } = evaluation;
      status.value =
        result.status === "matched"
          ? `监测中 · 命中“${rule?.name}”`
          : result.message;
    } catch {
      if (current === generation) status.value = "读取页面状态失败，请重试";
    }
  },
  { deep: true, immediate: true },
);
</script>

<template>
  <section class="current-page">
    <p class="eyebrow">CURRENT PAGE</p>
    <h3>{{ hostname || "浏览器内部页面" }}</h3>
    <p class="current-url">
      {{ tab.url ? privateUrl(tab.url) : "没有可用的页面地址" }}
    </p>
    <p class="page-status">
      <span class="status-dot" :class="{ off: !runnable }"></span>{{ status }}
    </p>
    <el-button
      type="primary"
      size="large"
      class="full-width"
      :disabled="busy || !runnable"
      :loading="busy"
      @click="emit('execute', tab.id!)"
      >对当前页面执行一次</el-button
    >
    <div class="page-controls">
      <el-button
        v-if="supported"
        text
        :disabled="busy"
        @click="emit('pause', hostname, !paused)"
        >{{ paused ? "恢复当前站点" : "暂停当前站点" }}</el-button
      ><el-button
        v-if="protectedTab"
        text
        type="warning"
        :disabled="busy"
        @click="emit('resume', tab.id!)"
        >恢复此标签页</el-button
      ><el-button
        v-if="grantRule && !sourceGranted && supported"
        text
        type="warning"
        :disabled="busy"
        @click="emit('grant', grantRule)"
        >授权规则站点</el-button
      >
    </div>
    <div v-if="recent" class="recent-result">
      <small>此标签页最近处理</small><strong>{{ recent.ruleName }}</strong>
      <p>{{ recent.message }}</p>
    </div>
    <p class="muted helper">按列表顺序匹配参与规则，每次执行第一条有效替换。</p>
  </section>
</template>
