import { EnvConfig } from "@/config/EnvConfig";
import Instance from "@/utils/Instance";
import { CUSTOM_ICON_MAP } from "@/models/icon-constant";
import { TabService } from "@/service/plugin/TabService";
import { SettingService } from "@/service/setting/SettingService";

export class TopBarService {

    private topBarElement: HTMLElement | null = null;
    private unsubscribeSetting: (() => void) | null = null;

    public static get ins(): TopBarService {
        return Instance.get(TopBarService);
    }

    public init() {
        this.destroy();
        if (EnvConfig.ins.isMobile || !EnvConfig.ins.plugin) {
            return;
        }

        const applyVisibility = (visible: boolean) => {
            if (visible && !this.topBarElement) {
                this.topBarElement = EnvConfig.ins.plugin.addTopBar({
                    icon: CUSTOM_ICON_MAP.BacklinkPanelFilter.id,
                    title: EnvConfig.ins.i18n.backlinkManager || "反链管家",
                    position: "right",
                    callback: () => {
                        TabService.ins.openBacklinkTabForActiveDocument();
                    }
                }) as HTMLElement | null;
            }
            if (this.topBarElement?.classList) {
                this.topBarElement.classList.toggle("fn__none", !visible);
            }
        };

        applyVisibility(SettingService.ins.SettingConfig?.topBarDisplay !== false);
        this.unsubscribeSetting = SettingService.ins.addListener((config, key) => {
            if (!key || key === "topBarDisplay") {
                applyVisibility(config?.topBarDisplay !== false);
            }
        });
    }

    public destroy() {
        this.unsubscribeSetting?.();
        this.unsubscribeSetting = null;
        if (this.topBarElement?.remove) {
            this.topBarElement.remove();
        }
        this.topBarElement = null;
    }
}
