<script setup lang="ts">
/** 两个扩展页面共用的品牌与全局开关，状态由后台快照驱动。 */
defineProps<{ enabled: boolean; disabled?: boolean; compact?: boolean }>();
defineEmits<{ toggle: [enabled: boolean] }>();
</script>

<template>
  <header class="app-header" :class="{ compact }">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">⇄</span>
      <div><strong>Replace URL</strong><small>让地址切换更简单</small></div>
    </div>
    <div class="global-control">
      <span>{{ enabled ? "自动替换已开启" : "自动替换已关闭" }}</span
      ><el-switch
        :model-value="enabled"
        :disabled="disabled"
        aria-label="全局自动替换"
        @change="$emit('toggle', Boolean($event))"
      />
    </div>
  </header>
</template>
