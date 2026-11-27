<script lang="ts" setup>
import { browser } from "wxt/browser";
import { ElMessage } from "element-plus";
import AppHeader from "../../components/AppHeader.vue";
import RuleSelector from "../../components/RuleSelector.vue";
import CurrentPage from "../../components/CurrentPage.vue";
import { useExtensionState } from "../../src/composables/useExtensionState";
import { send } from "../../src/platform/client";
import { requestRulePermission } from "../../src/platform/permissions";
import type { Rule } from "../../src/domain/types";

const {
  config,
  session,
  ready,
  busy,
  error,
  permissionRevision,
  perform,
  command,
} = useExtensionState();

/** 保持用户手势，授权不经后台代理；拒绝也不删除已保存规则。 */
async function grant(rule: Rule) {
  const request = requestRulePermission(rule);
  const allowed = await perform(() => request);
  permissionRevision.value++;
  if (allowed === true) ElMessage.success("授权成功");
  else if (allowed === false) ElMessage.info("未获得授权，规则已保留");
}

async function execute(tabId: number) {
  const message = await perform(() =>
    send<string>({ target: "background", type: "execute", tabId }),
  );
  if (message) ElMessage.info(message);
}

/** 浏览器对象只在脚本中调用，避免模板自动解包把它误识别为 Vue ref。 */
function openOptions() {
  return perform(() => browser.runtime.openOptionsPage());
}
</script>

<template>
  <div class="popup-shell">
    <AppHeader
      compact
      :enabled="config.enabled"
      :disabled="busy || !ready"
      @toggle="command({ type: 'set-enabled', enabled: $event })"
    />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <main v-else-if="ready" class="popup-main">
      <RuleSelector
        :config="config"
        :disabled="busy"
        @command="command($event, '运行配置已保存')"
        @select="command({ type: 'select-rule', id: $event }, '当前选择已保存')"
      /><CurrentPage
        :config="config"
        :session="session"
        :busy="busy"
        :permission-revision="permissionRevision"
        @execute="execute"
        @grant="grant"
        @pause="
          (host, paused) =>
            perform(() =>
              send({ target: 'background', type: 'pause-host', host, paused }),
            )
        "
        @resume="
          (tabId) =>
            perform(
              () => send({ target: 'background', type: 'resume-tab', tabId }),
              '已恢复此标签页',
            )
        "
      />
    </main>
    <el-skeleton v-else :rows="5" animated class="popup-main" />
    <footer class="popup-footer">
      <span>本地保存，无需账号</span
      ><el-button text type="primary" @click="openOptions"
        >管理规则 →</el-button
      >
    </footer>
  </div>
</template>
