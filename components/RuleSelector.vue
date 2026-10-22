<script setup lang="ts">
import type { Config } from "../src/domain/types";
/** 单选控件只发送意图，保存失败时自然保留父组件中的旧选中项。 */
defineProps<{ config: Config; disabled?: boolean }>();
defineEmits<{ select: [id: string] }>();
</script>

<template>
  <div class="rule-selector">
    <label for="active-rule">当前使用的规则</label>
    <el-select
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
    <p class="muted helper">一次只使用选中的一条规则，选择会自动保存在本机。</p>
  </div>
</template>
