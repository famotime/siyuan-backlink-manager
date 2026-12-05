import {
    Plugin,
} from "siyuan";
import "@/index.scss";


import { EnvConfig } from "./config/EnvConfig";
import { CacheManager } from "./config/CacheManager";
import { CUSTOM_ICON_MAP } from "./models/icon-constant";
import { SettingService, STORAGE_NAME } from "./service/setting/SettingService";
import { openSettingsDialog } from "./components/setting/setting-util";
import { DocumentService } from "./service/plugin/DocumentService";
import { DockService } from "./service/plugin/DockServices";
import { TopBarService } from "./service/plugin/TopBarService";
import { TabService } from "./service/plugin/TabService";
import { registerUndoCacheInvalidator } from "./service/backlink/time-capsule-undo-manager";
import {
    clearLastActiveCardCursor,
    clearLastActiveCursor,
    setLastActiveCursor,
    trackSelectionToActiveCursor,
} from "./components/panel/backlink-cursor-tracker";
import { logError } from "./utils/logger";


export default class PluginSample extends Plugin {
    private selectionChangeHandler: (() => void) | null = null;


    async onload() {
        EnvConfig.ins.init(this);
        await SettingService.ins.init()
        DockService.ins.init();
        TabService.ins.init();
        TopBarService.ins.init();
        DocumentService.ins.init();

        registerUndoCacheInvalidator((rootId: string) => {
            CacheManager.ins.invalidateDocumentBacklinkCaches(rootId);
        });

        // 图标的制作参见帮助文档
        for (const key in CUSTOM_ICON_MAP) {
            if (Object.prototype.hasOwnProperty.call(CUSTOM_ICON_MAP, key)) {
                const item = CUSTOM_ICON_MAP[key];
                this.addIcons(item.source);
            }
        }

        this.eventBus.on('switch-protyle', (e: any) => {
            const rootID = e.detail?.protyle?.block?.rootID;
            EnvConfig.ins.lastViewedDocId = rootID;
            if (rootID) {
                setLastActiveCursor({
                    rootId: rootID,
                    protyle: e.detail?.protyle,
                });
            }
        })
        this.eventBus.on('loaded-protyle-static', (e: any) => {
            if (EnvConfig.ins.isMobile && !EnvConfig.ins.lastViewedDocId) {
                EnvConfig.ins.lastViewedDocId = e.detail.protyle.block.rootID;
            }
        })

        // 监听内核事务与文档删除事件，精准使受影响文档的块序/源窗口缓存失效，避免读到过期数据
        this.eventBus.on('ws-main', (e: any) => {
            const payload = e?.detail;
            if (!payload) {
                return;
            }
            if (payload.cmd === 'transactions') {
                const rootIDs = payload.context?.rootIDs;
                if (Array.isArray(rootIDs)) {
                    for (const id of rootIDs) {
                        if (id) {
                            CacheManager.ins.invalidateDocumentStructureCaches(id);
                        }
                    }
                }
            } else if (payload.cmd === 'removeDoc') {
                const ids = payload.data?.ids;
                if (Array.isArray(ids)) {
                    for (const id of ids) {
                        if (id) {
                            CacheManager.ins.deleteBacklinkPanelAllCache(id);
                        }
                    }
                }
            }
        });

        // 全局监听主编辑区光标变动，高频捕获正文活动块
        if (typeof document !== "undefined") {
            this.selectionChangeHandler = () => {
                trackSelectionToActiveCursor(window);
            };
            document.addEventListener("selectionchange", this.selectionChangeHandler);
        }
    }




    onLayoutReady() {

    }

    async onunload() {
        if (typeof document !== "undefined" && this.selectionChangeHandler) {
            document.removeEventListener("selectionchange", this.selectionChangeHandler);
            this.selectionChangeHandler = null;
        }
        DocumentService.ins.destroy();
        TopBarService.ins.destroy();
        TabService.ins.destroy();
        CacheManager.ins.clearPendingInvalidations();
        clearLastActiveCursor();
        clearLastActiveCardCursor();
    }

    async uninstall() {
        try {
            await this.removeData(STORAGE_NAME);
        } catch (e) {
            logError(`[${this.name}] Failed to remove plugin data on uninstall:`, e);
        }
    }


    openSetting(): void {
        openSettingsDialog();
    }


}
