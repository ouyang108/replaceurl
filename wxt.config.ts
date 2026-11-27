import { defineConfig } from "wxt";

import AutoImport from "unplugin-auto-import/vite";
import Components from "unplugin-vue-components/vite";
import { ElementPlusResolver } from "unplugin-vue-components/resolvers";
/** 站点访问权限由用户主动授予，安装时不注入全站脚本。 */
export default defineConfig({
  modules: ["@wxt-dev/module-vue"],
  manifest: {
    name: "Replace URL · 地址替换",
    description:
      "保存多条替换规则，支持单条、多条或全部参与，按优先级自动替换网页地址，支持正则表达式。",
    minimum_chrome_version: "116",
    permissions: ["storage", "tabs", "webNavigation", "offscreen"],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: { default_title: "Replace URL · 地址替换" },
    content_security_policy: {
      extension_pages:
        "script-src 'self'; object-src 'self'; worker-src 'self'",
    },
  },
  vite: () => {
    return {
      plugins: [
        AutoImport({
          resolvers: [ElementPlusResolver()],
        }),
        Components({
          resolvers: [ElementPlusResolver()],
        }),
      ],
    };
  },
});
