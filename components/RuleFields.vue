<script setup lang="ts">
import { computed } from "vue";
import type { Rule } from "../src/domain/types";
import { KIND_LABELS } from "../src/domain/display";

/** 草稿只存在于编辑对话框中，未保存字段不会进入后台运行。 */
const rule = defineModel<Rule>({ required: true });
const hostsText = computed({
  get: () => rule.value.hosts.join("\n"),
  set: (value: string) => {
    rule.value.hosts = value
      .split(/[\n,，]+/)
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
  },
});
</script>

<template>
  <el-form label-position="top" class="rule-form" @submit.prevent>
    <p class="muted helper">
      切换替换类型会保留当前输入，请按新模式检查内容并重新测试。
    </p>
    <el-form-item label="规则名称" for="rule-name" required
      ><el-input
        id="rule-name"
        v-model="rule.name"
        aria-label="规则名称"
        maxlength="50"
        placeholder="例如：切换测试环境"
        show-word-limit
    /></el-form-item>
    <div class="form-columns">
      <el-form-item label="替换类型" for="rule-kind" required
        ><el-select id="rule-kind" v-model="rule.kind" aria-label="替换类型"
          ><el-option
            v-for="(label, kind) in KIND_LABELS"
            :key="kind"
            :label="label"
            :value="kind" /></el-select></el-form-item
      ><el-form-item label="规则开关"
        ><el-switch v-model="rule.enabled" aria-label="启用此规则"
      /></el-form-item>
    </div>
    <el-form-item label="查找内容" for="rule-search" required
      ><el-input
        id="rule-search"
        v-model="rule.search"
        aria-label="查找内容"
        :placeholder="
          rule.kind === 'regex'
            ? '^https://example\\.com/(.*)$'
            : '输入需要查找的内容'
        "
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 5 }"
    /></el-form-item>
    <el-form-item label="替换内容" for="rule-replacement"
      ><el-input
        id="rule-replacement"
        v-model="rule.replacement"
        aria-label="替换内容"
        :placeholder="
          rule.kind === 'regex'
            ? 'https://new.example.com/$1'
            : '输入替换后的内容，可为空'
        "
        type="textarea"
        :autosize="{ minRows: 2, maxRows: 5 }"
    /></el-form-item>
    <el-form-item v-if="rule.kind === 'regex'" label="正则标志"
      ><el-checkbox
        :model-value="rule.flags.includes('g')"
        @change="
          rule.flags = $event ? rule.flags + 'g' : rule.flags.replace('g', '')
        "
        >g · 替换全部</el-checkbox
      ><el-checkbox
        :model-value="rule.flags.includes('i')"
        @change="
          rule.flags = $event ? rule.flags + 'i' : rule.flags.replace('i', '')
        "
        >i · 忽略大小写</el-checkbox
      >
      <p class="muted helper">
        无需填写两侧 /。支持 $1、$2、$&lt;name&gt;，执行上限 100ms。
      </p></el-form-item
    >
    <el-form-item v-if="rule.kind === 'text'" label="替换次数"
      ><el-radio-group v-model="rule.replaceAll"
        ><el-radio :value="false">仅首次</el-radio
        ><el-radio :value="true">全部</el-radio></el-radio-group
      ></el-form-item
    >
    <p v-if="rule.kind === 'hostname'" class="muted helper">
      仅填写主机名，不包含协议、路径或端口。
    </p>
    <p v-if="rule.kind === 'prefix'" class="muted helper">
      按字面匹配完整地址开头，建议使用尾部 / 或改用正则限定路径边界。
    </p>
    <el-form-item label="作用范围"
      ><el-radio-group v-model="rule.scope"
        ><el-radio value="hosts">指定主机名</el-radio
        ><el-radio value="all">所有已授权网站</el-radio></el-radio-group
      ></el-form-item
    >
    <el-form-item
      v-if="rule.scope === 'hosts'"
      label="站点主机名"
      for="rule-hosts"
      required
      ><el-input
        id="rule-hosts"
        v-model="hostsText"
        aria-label="站点主机名"
        type="textarea"
        :rows="2"
        placeholder="example.com&#10;*.example.com"
      />
      <p class="muted helper">
        每行一个，不含协议、端口及路径。*.example.com 仅匹配子域名。
      </p></el-form-item
    >
    <el-alert
      v-else
      type="warning"
      :closable="false"
      title="此范围需申请所有 HTTP/HTTPS 网站访问权限；实际仍只执行当前选中的规则。"
    />
  </el-form>
</template>
