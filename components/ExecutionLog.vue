<script setup lang="ts">
import type { ExecutionRecord } from "../src/domain/types";
import { privateUrl } from "../src/domain/display";

/** 完整地址只有用户展开当前条目时显示，不在列表中默认暴露参数。 */
defineProps<{ records: ExecutionRecord[]; busy?: boolean }>();
defineEmits<{ clear: [] }>();
const time = (value: number) =>
  new Date(value).toLocaleTimeString("zh-CN", { hour12: false });
</script>

<template>
  <section class="panel log-panel">
    <div class="section-heading">
      <div>
        <h2>最近处理记录</h2>
        <p class="muted helper">仅在本次浏览器会话中保留，最多 100 条</p>
      </div>
      <el-button
        text
        :disabled="busy || !records.length"
        @click="$emit('clear')"
        >清空记录</el-button
      >
    </div>
    <p v-if="!records.length" class="muted log-empty">
      还没有处理记录。访问已授权的网站后，结果会出现在这里。
    </p>
    <details v-for="record in records" :key="record.id" class="log-item">
      <summary>
        <span class="log-time">{{ time(record.time) }}</span
        ><strong>{{ record.ruleName }}</strong
        ><span>{{ record.message }}</span>
      </summary>
      <p class="muted">{{ privateUrl(record.source) }}</p>
      <div class="url-result">
        <small>完整源地址 · 标签页 {{ record.tabId }}</small
        ><code>{{ record.source }}</code>
      </div>
      <div v-if="record.target" class="url-result">
        <small>完整目标地址</small><code>{{ record.target }}</code>
      </div>
    </details>
  </section>
</template>
