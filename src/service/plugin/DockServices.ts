import { EnvConfig } from "@/config/EnvConfig";
import { CUSTOM_ICON_MAP } from "@/models/icon-constant";
import Instance from "@/utils/Instance";
import BacklinkPanelDockSvelte from "@/components/dock/backlink-filter-panel-dock.svelte";
import { SettingService } from "@/service/setting/SettingService";
import { clearProtyleGutters } from "@/utils/html-util";
import { logWarn } from "@/utils/logger";
import {
    attachBacklinkPanelScrollCleanup,
} from "./backlink-panel-host.js";

export const BACKLINK_PANEL_DOCK_TYPE = "backlink-panel-dock";

/**
 * 默认 Dock 配置：将图标显示在侧栏右下角（RightBottom），
 * 与思源官方原生反链停靠位置一致，点击时与右下侧栏常规面板（如文档助手、原生反链）同分区互斥切换（替代原面板），
 * 避免因处于 RightTop 导致与 RightBottom 面板同时展开/分栏并存。
 */
export const DEFAULT_BACKLINK_DOCK_CONFIG = {
    position: "RightBottom" as const,
    size: { width: 300, height: 0 },
    icon: CUSTOM_ICON_MAP.BacklinkPanelFilter.id,
    title: EnvConfig.ins.i18n?.dockTitle || "反链管家 Dock",
    hotkey: "⌥⇧B",
    show: false,
};

export class DockService {

    public static get ins(): DockService {
        return Instance.get(DockService);
    }

    init() {
        addBacklinkPanelDock();

    }


}


function addBacklinkPanelDock() {
    if (!EnvConfig.ins || !EnvConfig.ins.plugin) {
        logWarn("添加反链面板 dock 失败。")
        return;
    }
    let dockDisplay = SettingService.ins.SettingConfig.dockDisplay;
    if (!dockDisplay) {
        return;
    }

    let plugin = EnvConfig.ins.plugin;
    let backlinkPanelSvelte: BacklinkPanelDockSvelte;
    let detachScrollCleanup: () => void;
    plugin.addDock({
        config: {
            ...DEFAULT_BACKLINK_DOCK_CONFIG,
            title: EnvConfig.ins.i18n?.dockTitle || DEFAULT_BACKLINK_DOCK_CONFIG.title,
        },
        data: {},
        type: BACKLINK_PANEL_DOCK_TYPE,
        resize() {
            if (backlinkPanelSvelte) {
                backlinkPanelSvelte.resize(this.element.clientWidth);
            }
        },
        update() {
        },
        init() {
            this.element.innerHTML = "";
            this.element.classList.add("fn__flex-column", "backlink-panel-dock-host");
            backlinkPanelSvelte = new BacklinkPanelDockSvelte({
                target: this.element,
                props: {
                }
            });
            detachScrollCleanup = attachBacklinkPanelScrollCleanup({
                element: this.element,
                onCleanup: () => clearProtyleGutters(this.element),
            });

            if (EnvConfig.ins.isMobile) {
                backlinkPanelSvelte.resize(1);
            }
        },
        destroy() {
            detachScrollCleanup?.();
            backlinkPanelSvelte.$destroy();
        }
    });
}
