<script setup lang="ts">
import { ref } from "vue";
import { ElMessage } from "element-plus";
import type { Rule } from "../src/domain/types";
import { createRuleBundle, parseRuleBundle } from "../src/domain/rule-transfer";
import { KIND_LABELS } from "../src/domain/display";

/** 文件传输只负责选择和格式处理，实际配置写入由父页面提交后台。 */
defineProps<{ rules: Rule[]; disabled: boolean }>();
const emit = defineEmits<{ import: [rules: Rule[]] }>();
const fileInput = ref<HTMLInputElement>();
const exportDialog = ref(false);
const selected = ref<Rule[]>([]);

/** 将表格当前行的规则类型映射为界面显示名称。 */
function kindLabel(rule: Rule): string {
  return KIND_LABELS[rule.kind];
}

/** 在本机生成 JSON 下载，不访问网络或浏览器同步服务。 */
function download(rules: Rule[]) {
  try {
    const bundle = createRuleBundle(rules);
    const content = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(content);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `replace-url-rules-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportDialog.value = false;
    ElMessage.success(`已导出 ${rules.length} 条规则`);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : String(error));
  }
}

/** 文件先完整解析和校验，只有整个规则包有效时才通知父页面写入。 */
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 2 * 1024 * 1024) throw new Error("规则文件不能超过 2 MB。");
    const rules = parseRuleBundle(JSON.parse(await file.text()));
    emit("import", rules);
  } catch (error) {
    ElMessage.error(
      error instanceof Error ? error.message : "读取规则文件失败。",
    );
  } finally {
    // 允许用户修正同一文件后重新选择并再次导入。
    input.value = "";
  }
}
</script>

<template>
  <div class="rule-transfer">
    <input
      ref="fileInput"
      data-testid="rule-import-input"
      type="file"
      accept=".json,application/json"
      hidden
      @change="importFile"
    />
    <el-button :disabled="disabled" @click="fileInput?.click()">
      导入配置
    </el-button>
    <el-button :disabled="disabled || !rules.length" @click="download(rules)">
      导出全部
    </el-button>
    <el-button
      :disabled="disabled || !rules.length"
      @click="
        selected = [];
        exportDialog = true;
      "
    >
      选择导出
    </el-button>
    <span class="muted helper transfer-note"
      >导入会追加规则；新浏览器需重新授权站点</span
    >

    <el-dialog
      v-model="exportDialog"
      title="选择要导出的规则"
      width="620px"
      :close-on-click-modal="false"
    >
      <el-table
        :data="rules"
        row-key="id"
        max-height="420"
        @selection-change="selected = $event"
      >
        <el-table-column type="selection" width="48" />
        <el-table-column prop="name" label="规则名称" min-width="150" />
        <el-table-column label="类型" width="110">
          <template #default="{ row }">{{ kindLabel(row as Rule) }}</template>
        </el-table-column>
        <el-table-column label="站点范围" min-width="180">
          <template #default="{ row }">
            {{ row.scope === "all" ? "所有已授权网站" : row.hosts.join("、") }}
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="exportDialog = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!selected.length"
          @click="download(selected)"
        >
          导出所选（{{ selected.length }}）
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.rule-transfer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 18px;
}

.transfer-note {
  flex-basis: 100%;
  margin-top: 0;
  text-align: right;
}
</style>
