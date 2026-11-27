<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Config, Evaluation, Rule } from "../src/domain/types";
import {
  evaluateRules,
  participatingRules,
} from "../src/domain/rule-selection";
import { evaluateRule, errorText } from "../src/domain/rules";
import { isolatedRegex } from "../src/regex/isolated";

/** 编辑器测试可忽略运行开关；当前选中规则测试使用真实开关状态。 */
const props = defineProps<{
  rule?: Rule;
  /** 已保存配置预览走与后台一致的多规则评估；草稿编辑仍只测试当前规则。 */
  config?: Config;
  /** 各规则的站点授权，用于显示实际命中项的权限提示。 */
  permissions?: Record<string, boolean>;
  previewDraft?: boolean;
  runtimeBlock?: string;
  granted?: boolean;
  /** 测试已保存规则时，需要与实际运行一致地提示站点暂停。 */
  pausedHosts?: string[];
}>();
const source = ref("");
const running = ref(false);
const result = ref<Evaluation>();
const matchedRule = ref<Rule>();
const canTest = computed(() =>
  props.config ? participatingRules(props.config).length > 0 : !!props.rule,
);
const resultGranted = computed(() =>
  props.config
    ? !!(matchedRule.value && props.permissions?.[matchedRule.value.id])
    : props.granted,
);
let generation = 0;
watch(
  () => [props.rule, props.config, props.runtimeBlock],
  () => {
    generation++;
    result.value = undefined;
    matchedRule.value = undefined;
  },
  { deep: true },
);
const captures = computed(() => Object.entries(result.value?.captures ?? {}));
/** 草稿可以独立预览；已保存规则按测试输入的站点提示当前运行阻断原因。 */
const effectiveBlock = computed(() => {
  if (props.previewDraft) return "";
  if (props.runtimeBlock) return props.runtimeBlock;
  try {
    if (props.pausedHosts?.includes(new URL(source.value).hostname))
      return "当前测试站点已暂停。";
  } catch {
    /* 非法测试 URL 的具体错误由规则引擎反馈。 */
  }
  return "";
});

/** 测试不会导航或改变用户选择，输入变化时丢弃已过时的显示结果。 */
async function testRule() {
  if (!canTest.value || running.value) return;
  const current = ++generation;
  running.value = true;
  try {
    if (props.config) {
      const tested = await evaluateRules(
        props.config,
        source.value,
        isolatedRegex,
        () => current === generation,
      );
      if (current === generation) {
        result.value = tested.result;
        matchedRule.value = tested.rule;
      }
    } else if (props.rule) {
      const draft = { ...props.rule, hosts: [...props.rule.hosts] };
      if (props.previewDraft) {
        draft.enabled = true;
        delete draft.pausedReason;
      }
      const tested = await evaluateRule(draft, source.value, isolatedRegex);
      if (current === generation) result.value = tested;
    }
  } catch (error) {
    if (current === generation)
      result.value = {
        status: "invalid",
        source: source.value,
        message: errorText(error),
      };
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <section class="tester">
    <div class="section-heading">
      <h3>替换预览</h3>
      <span class="muted">仅测试，不打开页面</span>
    </div>
    <label for="test-url">测试 URL</label>
    <div class="test-input">
      <el-input
        id="test-url"
        v-model="source"
        aria-label="测试 URL"
        placeholder="https://example.com/path"
        clearable
        @input="
          generation++;
          result = undefined;
        "
        @keyup.enter="testRule"
      /><el-button
        :loading="running"
        :disabled="!canTest || !source"
        @click="testRule"
        >测试替换</el-button
      >
    </div>
    <p v-if="effectiveBlock" class="warning-text helper">
      {{ effectiveBlock }} 可以预览，当前不会自动执行。
    </p>
    <p v-else-if="!resultGranted" class="warning-text helper">
      仅预览，尚未确认站点授权；授权后才可自动执行。
    </p>
    <div v-if="result" class="test-result" :class="result.status">
      <strong data-testid="test-message">{{ result.message }}</strong>
      <p
        v-if="config && matchedRule && result.status === 'matched'"
        data-testid="matched-rule"
      >
        命中规则：{{ matchedRule.name }}
      </p>
      <div class="url-result">
        <small>原地址</small><code>{{ result.source }}</code>
      </div>
      <div v-if="result.target" class="url-result">
        <small>目标地址</small
        ><code class="target-url" data-testid="test-target">{{
          result.target
        }}</code>
      </div>
      <div v-if="captures.length" class="capture-list">
        <span v-for="[name, value] in captures" :key="name"
          ><code>${{ name }}</code> = {{ value || "（空）" }}</span
        >
      </div>
    </div>
  </section>
</template>
