<script setup lang="ts">
import { computed, onUnmounted, ref, toRaw, watch } from "vue";
import { ElMessageBox } from "element-plus";
import type { Rule } from "../src/domain/types";
import { newRule, validateRule } from "../src/domain/rules";
import RuleFields from "./RuleFields.vue";
import RuleTester from "./RuleTester.vue";

/** 对话框隔离草稿及未保存状态，父组件保存成功才关闭。 */
const props = defineProps<{
  open: boolean;
  rule?: Rule;
  busy: boolean;
  saved: Rule[];
}>();
const emit = defineEmits<{ close: []; save: [rule: Rule] }>();
const draft = ref<Rule>(newRule());
const initial = ref("");
const submitted = ref(false);
const errors = computed(() =>
  submitted.value ? validateRule(draft.value) : [],
);
const dirty = computed(() => JSON.stringify(draft.value) !== initial.value);
const duplicate = computed(() =>
  props.saved.some(
    (rule) =>
      rule.id !== draft.value.id &&
      rule.kind === draft.value.kind &&
      rule.search === draft.value.search &&
      rule.replacement === draft.value.replacement &&
      rule.flags === draft.value.flags &&
      rule.scope === draft.value.scope &&
      JSON.stringify(rule.hosts) === JSON.stringify(draft.value.hosts) &&
      rule.replaceAll === draft.value.replaceAll,
  ),
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    draft.value = props.rule ? structuredClone(toRaw(props.rule)) : newRule();
    initial.value = JSON.stringify(draft.value);
    submitted.value = false;
  },
);

/** 页面离开与对话框关闭均保护未提交的用户输入。 */
function beforeUnload(event: BeforeUnloadEvent) {
  if (props.open && dirty.value) {
    event.preventDefault();
    event.returnValue = "";
  }
}
window.addEventListener("beforeunload", beforeUnload);
onUnmounted(() => window.removeEventListener("beforeunload", beforeUnload));

async function close() {
  if (props.busy) return;
  if (dirty.value) {
    try {
      await ElMessageBox.confirm("修改尚未保存，确定放弃吗？", "放弃本次修改", {
        confirmButtonText: "放弃修改",
        cancelButtonText: "继续编辑",
        type: "warning",
      });
    } catch {
      return;
    }
  }
  emit("close");
}

/** 重新保存成功的表达式可解除旧超时原因，后续仍受独立隔离保护。 */
function save() {
  submitted.value = true;
  if (errors.value.length) return;
  const normalized = structuredClone(toRaw(draft.value));
  delete normalized.pausedReason;
  emit("save", normalized);
}
</script>

<template>
  <el-dialog
    :model-value="open"
    :title="rule ? '编辑替换规则' : '新增替换规则'"
    width="740px"
    :close-on-click-modal="false"
    :before-close="close"
    destroy-on-close
    top="5vh"
  >
    <RuleFields v-model="draft" />
    <el-alert
      v-for="message in errors"
      :key="message"
      :title="message"
      type="error"
      :closable="false"
      class="form-alert"
    />
    <el-alert
      v-if="duplicate"
      title="已存在相同替换内容的规则；可以保存，实际只执行当前选中项。"
      type="warning"
      :closable="false"
      class="form-alert"
    />
    <RuleTester :rule="draft" preview-draft />
    <p class="muted helper">
      自动导航可能丢失当前页面未提交的表单内容。请先用测试地址确认结果。
    </p>
    <template #footer
      ><el-button :disabled="busy" @click="close">取消</el-button
      ><el-button type="primary" :loading="busy" @click="save"
        >保存规则</el-button
      ></template
    >
  </el-dialog>
</template>
