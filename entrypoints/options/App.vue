<script setup lang="ts">
import { computed, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import AppHeader from "../../components/AppHeader.vue";
import RuleSelector from "../../components/RuleSelector.vue";
import RuleList from "../../components/RuleList.vue";
import RuleEditor from "../../components/RuleEditor.vue";
import RuleTester from "../../components/RuleTester.vue";
import ExecutionLog from "../../components/ExecutionLog.vue";
import RuleTransfer from "../../components/RuleTransfer.vue";
import { useExtensionState } from "../../src/composables/useExtensionState";
import { useRulePermissions } from "../../src/composables/useRulePermissions";
import { requestRulePermission } from "../../src/platform/permissions";
import { send } from "../../src/platform/client";
import type { Rule } from "../../src/domain/types";

const {
  config,
  session,
  ready,
  busy,
  error,
  currentRule,
  permissionRevision,
  command,
  perform,
} = useExtensionState();
const rules = computed(() => config.value.rules);
const granted = useRulePermissions(rules, permissionRevision);
const editorOpen = ref(false);
const editing = ref<Rule>();
const runtimeBlock = computed(() =>
  !config.value.enabled
    ? "全局自动替换已关闭。"
    : config.value.executionMode !== "single"
      ? ""
      : currentRule.value?.pausedReason ||
        (!currentRule.value?.enabled ? "当前规则已关闭。" : ""),
);

/** 修改只进入编辑器草稿，不在保存之前改变运行配置。 */
function edit(rule?: Rule) {
  editing.value = rule;
  editorOpen.value = true;
}

/** 保存与授权分开：拒绝授权仍完整保留用户已填写的规则。 */
async function save(rule: Rule) {
  const result = await command({ type: "save-rule", rule }, "规则已保存");
  if (result) editorOpen.value = false;
}

/** 导入由后台串行追加，只有持久化成功后才显示成功状态。 */
async function importRules(imported: Rule[]) {
  await command(
    { type: "import-rules", rules: imported },
    `已导入 ${imported.length} 条规则`,
  );
}

/** 在用户直接点击的调用栈内请求授权，不能先等待后台响应。 */
async function grant(rule: Rule) {
  const request = requestRulePermission(rule);
  const result = await perform(() => request);
  permissionRevision.value++;
  if (result === true) ElMessage.success("站点访问权限已授予");
  else if (result === false) ElMessage.info("未获得授权，规则已保留");
}

async function remove(rule: Rule) {
  try {
    await ElMessageBox.confirm(
      `确定删除“${rule.name}”吗？${config.value.executionMode === "single" && config.value.selectedRuleId === rule.id ? "删除后将选中剩余第一项。" : ""}`,
      "删除规则",
      {
        confirmButtonText: "确认删除",
        cancelButtonText: "取消",
        type: "warning",
      },
    );
  } catch {
    return;
  }
  await command({ type: "delete-rule", id: rule.id }, "规则已删除");
}
</script>

<template>
  <div class="workspace">
    <AppHeader
      :enabled="config.enabled"
      :disabled="busy || !ready"
      @toggle="command({ type: 'set-enabled', enabled: $event })"
    />
    <main class="workspace-main">
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <template v-else-if="ready">
        <section class="page-intro">
          <div>
            <p class="eyebrow">YOUR URL, YOUR WAY</p>
            <h1>把常用的地址切换，交给规则。</h1>
            <p class="muted">
              同时使用多个网站的替换规则。所有配置只保存在你的浏览器中。
            </p>
          </div>
          <el-button
            type="primary"
            size="large"
            :disabled="busy || rules.length >= 100"
            @click="edit()"
            >新增规则</el-button
          >
        </section>
        <div class="workspace-grid">
          <section class="panel rules-panel">
            <div class="section-heading">
              <div>
                <h2>
                  我的替换规则
                  <span class="count-pill">{{ rules.length }} / 100</span>
                </h2>
                <p class="muted helper">
                  从上到下匹配，第一条有效替换优先；上移、下移调整优先级
                </p>
              </div>
            </div>
            <RuleTransfer
              :rules="rules"
              :disabled="busy || !ready"
              @import="importRules"
            />
            <RuleList
              :config="config"
              :granted="granted"
              :busy="busy"
              @select="
                command({ type: 'select-rule', id: $event }, '当前选择已保存')
              "
              @edit="edit"
              @participate="
                (id, selected) =>
                  command({ type: 'set-rule-participation', id, selected })
              "
              @remove="remove"
              @toggle="
                (rule, enabled) =>
                  command({ type: 'toggle-rule', id: rule.id, enabled })
              "
              @move="
                (id, direction) => command({ type: 'move-rule', id, direction })
              "
              @grant="grant"
            />
          </section>
          <aside class="panel preview-panel">
            <div class="section-heading">
              <h2>当前方案</h2>
              <span class="status-dot" :class="{ off: !config.enabled }"></span>
            </div>
            <RuleSelector
              :config="config"
              :disabled="busy"
              @command="command($event, '运行配置已保存')"
              @select="
                command({ type: 'select-rule', id: $event }, '当前选择已保存')
              "
            /><RuleTester
              :config="config"
              :permissions="granted"
              :runtime-block="runtimeBlock"
              :paused-hosts="session.pausedHosts"
              :granted="currentRule ? granted[currentRule.id] : false"
            />
            <div class="info-note">
              <strong>切换后何时生效？</strong>
              <p>
                下一次地址变化时使用新选择。切换不会自动修改已打开的页面，可从插件弹窗手动执行一次。
              </p>
            </div>
          </aside>
        </div>
        <ExecutionLog
          :records="session.records"
          :busy="busy"
          @clear="
            perform(
              () => send({ target: 'background', type: 'clear-records' }),
              '记录已清空',
            )
          "
        />
        <footer class="page-footer">
          本地保存 · 按优先级匹配 · 正则隔离保护 <span>Replace URL 1.0</span>
        </footer>
      </template>
      <el-skeleton v-else :rows="8" animated />
    </main>
    <RuleEditor
      :open="editorOpen"
      :rule="editing"
      :saved="rules"
      :busy="busy"
      @close="editorOpen = false"
      @save="save"
    />
  </div>
</template>
