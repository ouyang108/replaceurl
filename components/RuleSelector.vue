<script setup lang="ts">
import type { Config, ConfigCommand } from "../src/domain/types";
/** 运行模式和参与项都提交后台保存；失败时保持父组件中的原状态。 */
defineProps<{ config: Config; disabled?: boolean }>();
defineEmits<{ select: [id: string]; command: [command: ConfigCommand] }>();
</script>

<template>
  <div class="rule-selector">
    <label>运行模式</label>
    <el-radio-group
      :model-value="config.executionMode"
      :disabled="disabled"
      aria-label="运行模式"
      @change="
        $emit('command', {
          type: 'set-execution-mode',
          mode: $event as Config['executionMode'],
        })
      "
    >
      <el-radio-button value="single">单条规则</el-radio-button>
      <el-radio-button value="multiple">多条规则</el-radio-button>
      <el-radio-button value="all">全部规则</el-radio-button>
    </el-radio-group>
    <label for="active-rule" style="margin-top: 14px">当前使用的规则</label>
    <el-select
      v-if="config.executionMode === 'single'"
      id="active-rule"
      :model-value="config.selectedRuleId ?? undefined"
      :disabled="disabled || !config.rules.length"
      placeholder="请先创建替换规则"
      aria-label="当前使用的规则"
      @change="$emit('select', String($event))"
    >
      <el-option
        v-for="rule in config.rules"
        :key="rule.id"
        :value="rule.id"
        :label="rule.name"
        ><span>{{ rule.name }}</span
        ><small class="option-note">{{
          rule.pausedReason ? "超时暂停" : rule.enabled ? "" : "已关闭"
        }}</small></el-option
      >
    </el-select>
    <el-select
      v-else-if="config.executionMode === 'multiple'"
      id="active-rule"
      multiple
      :model-value="config.selectedRuleIds"
      :disabled="disabled || !config.rules.length"
      aria-label="参与执行的规则"
      placeholder="选择需要同时使用的规则"
      @change="$emit('command', { type: 'select-rules', ids: $event })"
    >
      <el-option
        v-for="rule in config.rules"
        :key="rule.id"
        :value="rule.id"
        :label="rule.name"
      />
    </el-select>
    <p v-else class="muted helper">
      全部已启用且未暂停的规则参与匹配，新增规则也会自动参与。
    </p>
    <p class="muted helper">
      按列表顺序执行第一条有效替换。模式与选择自动保存在本机。
    </p>
  </div>
</template>
