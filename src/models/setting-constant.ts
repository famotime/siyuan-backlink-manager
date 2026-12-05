import { EnvConfig } from "@/config/EnvConfig";
import { ItemProperty, TabProperty } from "./setting-model";

// 设置页文案走 i18n（zh/en），i18n 未加载时回退中文
export function getSettingTabArray(): TabProperty[] {
    const i18n = EnvConfig.ins.i18n || {};
    let tabProperties: TabProperty[] = [];

    tabProperties.push(
        new TabProperty({
            key: "backlink-panel-setting",
            name: i18n.tabNameBacklinkPanel || "反链面板",
            iconKey: "iconLink",
            props: [
                new ItemProperty({
                    key: "dockDisplay",
                    type: "switch",
                    name: i18n.settingDockDisplay || "显示侧栏 Dock 图标",
                    description:
                        i18n.settingDockDisplayDesc ||
                        "开启后在思源侧栏右下角显示反链管家 Dock 入口（切换后需重启/重载插件生效），默认开启。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "topBarDisplay",
                    type: "switch",
                    name: i18n.settingTopBarDisplay || "显示顶栏入口按钮",
                    description:
                        i18n.settingTopBarDisplayDesc ||
                        "开启后在思源顶部工具栏右侧显示快速打开反链页签的图标，默认开启。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "documentBottomDisplay",
                    type: "switch",
                    name: i18n.settingDocumentBottomDisplay || "文档底部显示反链面板",
                    description:
                        i18n.settingDocumentBottomDisplayDesc ||
                        "在存在反向链接的文档正文底部自动显示反链管理面板（可在文档标题菜单按单篇覆写），默认关闭。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "flashCardBottomDisplay",
                    type: "switch",
                    name: i18n.settingFlashCardBottomDisplay || "闪卡复习底部显示反链面板",
                    description:
                        i18n.settingFlashCardBottomDisplayDesc ||
                        "在间隔重复闪卡卡片底部显示关联反链面板，默认关闭。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "showBacklinkProtyleBreadcrumb",
                    type: "switch",
                    name: i18n.settingShowBreadcrumb || "显示面包屑",
                    description: i18n.settingShowBreadcrumbDesc || "在反链块上方显示层级面包屑导航，默认关闭。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "showReferencedTargetBlock",
                    type: "switch",
                    name: i18n.settingShowTargetBlock || "显示被引用目标块",
                    description: i18n.settingShowTargetBlockDesc || "在反链内容下方显示被引用的块或文档标题卡片，点击可快速跳转定位，默认关闭。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "backlinkContextPreset",
                    type: "select",
                    name: i18n.settingContextPreset || "上下文预算预设",
                    description:
                        i18n.settingContextPresetDesc ||
                        "控制核心/近邻/扩展层级下可展示的上下文片段数量与字符预算，切换后立即更新默认预算。",
                    options: [
                        { value: "compact", name: i18n.settingContextPresetCompact || "紧凑 (Compact)" },
                        { value: "balanced", name: i18n.settingContextPresetBalanced || "均衡 (Balanced)" },
                        { value: "expanded", name: i18n.settingContextPresetExpanded || "完整 (Expanded)" },
                    ],
                }),
                new ItemProperty({
                    key: "defaultExpandedListItemLevel",
                    type: "number",
                    min: 0,
                    max: 10,
                    name: i18n.settingDefaultExpandedListLevel || "列表默认展开层级",
                    description:
                        i18n.settingDefaultExpandedListLevelDesc ||
                        "反链预览内嵌套列表的默认展开层数（0 表示不强制展开），默认 0。",
                    tips: "",
                }),
                new ItemProperty({
                    key: "enableLogPrint",
                    type: "switch",
                    name: i18n.settingEnableLog || "日志打印",
                    description: i18n.settingEnableLogDesc || "开启后在浏览器控制台输出调试日志，默认关闭。",
                    tips: "",
                }),
            ],
        })
    );

    return tabProperties;
}

