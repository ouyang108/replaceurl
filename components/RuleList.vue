<script setup lang="ts">
import type { Config, Rule } from "../src/domain/types";
import { KIND_LABELS } from "../src/domain/display";
import { computed } from "vue";
import { participatingRules } from "../src/domain/rule-selection";

/** 列表不承担存储逻辑，所有操作交给父页面提交后台。 */
const props = defineProps<{
  config: Config;
  granted: Record<string, boolean>;
  busy: boolean;
}>();
const participating = computed(
  () => new Set(participatingRules(props.config).map((rule) => rule.id)),
);
defineEmits<{
  select: [id: string];
  participate: [id: string, selected: boolean];
  edit: [rule: Rule];
  remove: [rule: Rule];
  toggle: [rule: Rule, enabled: boolean];
  move: [id: string, direction: -1 | 1];
  grant: [rule: Rule];
}>();
</script>

<template>
  <div v-if="!config.rules.length" class="empty-state">
    <div class="empty-symbol">⇄</div>
    <h3>从第一条替换规则开始</h3>
    <p>
      例如将 old.example.com 替换为 new.example.com。<br />保存多个规则，按需选择单条、多条或全部运行。
    </p>
  </div>
  <div v-else class="rule-list">
    <article
      v-for="(rule, index) in config.rules"
      :key="rule.id"
      class="rule-row"
      :class="{ selected: participating.has(rule.id) }"
      data-testid="rule-row"
      :data-selected="participating.has(rule.id)"
    >
      <div class="rule-row-heading">
        <div class="rule-title">
          <span class="rule-number">{{
            String(index + 1).padStart(2, "0")
          }}</span
          ><strong>{{ rule.name }}</strong
          ><el-tag v-if="participating.has(rule.id)" size="small" effect="dark"
            >已参与</el-tag
          >
        </div>
        <el-switch
          :model-value="rule.enabled"
          :disabled="busy"
          :aria-label="`${rule.name}开关`"
          @change="$emit('toggle', rule, Boolean($event))"
        />
      </div>
      <div class="rule-tags">
        <el-tag type="info" size="small">{{ KIND_LABELS[rule.kind] }}</el-tag
        ><span>{{
          rule.scope === "all" ? "所有已授权网站" : rule.hosts.join("、")
        }}</span
        ><el-tag v-if="rule.pausedReason" type="danger" size="small"
          >超时暂停</el-tag
        ><el-tag v-else-if="!granted[rule.id]" type="warning" size="small"
          >待授权</el-tag
        ><span v-else class="success-text">已授权</span>
      </div>
      <div class="replacement-line">
        <code :title="rule.search">{{ rule.search }}</code
        ><span>→</span
        ><code :title="rule.replacement">{{
          rule.replacement || "（空文本）"
        }}</code>
      </div>
      <div class="row-actions">
        <div>
          <el-button
            v-if="config.executionMode === 'single'"
            size="small"
            :type="config.selectedRuleId === rule.id ? 'primary' : 'default'"
            :disabled="busy || config.selectedRuleId === rule.id"
            :aria-label="`选用${rule.name}`"
            @click="$emit('select', rule.id)"
            >{{
              config.selectedRuleId === rule.id ? "已选用" : "选用"
            }}</el-button
          >
          <el-checkbox
            v-else-if="config.executionMode === 'multiple'"
            :model-value="participating.has(rule.id)"
            :disabled="busy"
            :aria-label="`参与执行${rule.name}`"
            @change="$emit('participate', rule.id, Boolean($event))"
            >参与执行</el-checkbox
          >
          <el-button size="small" :disabled="busy" @click="$emit('edit', rule)"
            >编辑</el-button
          ><el-button
            v-if="!granted[rule.id]"
            size="small"
            type="warning"
            plain
            :disabled="busy"
            @click="$emit('grant', rule)"
            >授权站点</el-button
          ><el-button
            v-if="rule.pausedReason"
            size="small"
            :disabled="busy"
            @click="$emit('toggle', rule, true)"
            >重新启用</el-button
          >
        </div>
        <div>
          <el-button
            size="small"
            text
            :disabled="busy || index === 0"
            :aria-label="`上移${rule.name}`"
            @click="$emit('move', rule.id, -1)"
            >上移</el-button
          ><el-button
            size="small"
            text
            :disabled="busy || index === config.rules.length - 1"
            :aria-label="`下移${rule.name}`"
            @click="$emit('move', rule.id, 1)"
            >下移</el-button
          ><el-button
            size="small"
            type="danger"
            text
            :disabled="busy"
            :aria-label="`删除${rule.name}`"
            @click="$emit('remove', rule)"
            >删除</el-button
          >
        </div>
      </div>
    </article>
  </div>
</template>
