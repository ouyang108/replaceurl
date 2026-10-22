import { ref, watch, type Ref } from "vue";
import type { Rule } from "../domain/types";
import { hasRulePermission } from "../platform/permissions";

/** 根据列表及授权事件异步刷新状态；使用批次号避免较慢旧查询覆盖新列表。 */
export function useRulePermissions(rules: Ref<Rule[]>, revision: Ref<number>) {
  const granted = ref<Record<string, boolean>>({});
  let batch = 0;
  watch(
    [rules, revision],
    async () => {
      const current = ++batch;
      const results = await Promise.all(
        rules.value.map(
          async (rule) =>
            [
              rule.id,
              await hasRulePermission(rule).catch(() => false),
            ] as const,
        ),
      );
      if (current === batch) granted.value = Object.fromEntries(results);
    },
    { immediate: true },
  );
  return granted;
}
