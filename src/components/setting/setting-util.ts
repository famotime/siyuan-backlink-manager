import { EnvConfig } from "@/config/EnvConfig";
import { Dialog } from "siyuan";
import SettingPageSvelte from "@/components/setting/setting-page.svelte"




export function openSettingsDialog() {
    let isMobile = EnvConfig.ins.isMobile;
    // 生成Dialog内容
    const dialogId = "backlink-panel-setting-" + Date.now();
    let settingPage: SettingPageSvelte | null = null;
    // 创建dialog
    const settingDialog = new Dialog({
        title: EnvConfig.ins.i18n?.settingTitle || "反链管家设置",
        content: `
          <div id="${dialogId}" style="overflow: hidden; position: relative; height: 100%;"></div>
          `,
        width: isMobile ? "92vw" : "680px",
        height: isMobile ? "50vw" : "380px",
        destroyCallback: () => {
            settingPage?.$destroy?.();
            settingPage = null;
        },
    });

    settingPage = new SettingPageSvelte({
        target: settingDialog.element.querySelector(`#${dialogId}`),
    });


}