/**
 * 文档底部反链面板显示决策（纯函数，无 DOM / API 依赖）。
 *
 * 决策链与语义（与旧 getDocumentBottomBacklinkPanelDisplay 内联逻辑一致）：
 * 1. 硬性门控（不可被属性覆盖，任一命中即不显示）：
 *    - 闪卡宿主且未开启 flashCardBottomDisplay；
 *    - 宿主不在页签文档（layout__center）、悬浮窗（block__popover）、搜索预览（searchPreview）之内。
 * 2. 基线：全局设置 documentBottomDisplay 开启，且该文档确实存在反链（SQL 判定）。
 * 3. 块属性三态覆盖：custom-document-bottom-show-backlink-filter-panel
 *    - "1"  → 强制显示；
 *    - "-1" → 强制隐藏；
 *    - 其余（空 / 缺失）→ 继承基线结果。
 */

/**
 * @param {object} [options] 参数对象
 * @param {boolean} [options.isCardBlock] 宿主是否位于闪卡界面（card__block）
 * @param {boolean} [options.flashCardBottomDisplay] 设置项：闪卡界面显示底部反链面板
 * @param {boolean} [options.isLayoutCenter] 宿主是否位于主区文档（layout__center）
 * @param {boolean} [options.isPopoverBlock] 宿主是否位于悬浮窗（block__popover）
 * @param {boolean} [options.isSearchDialog] 宿主是否位于搜索预览（searchPreview）
 * @param {boolean} [options.globalDocumentBottomDisplay] 设置项：全局文档底部显示反链面板
 * @param {boolean} [options.hasBacklinks] 该文档是否存在反链（SQL 判定结果）
 * @param {string|null} [options.attributeOverride] 块属性覆盖值："1" / "-1" / 其余视为继承
 * @returns {boolean} 是否显示底部反链面板
 */
export function resolveBacklinkBottomPanelDisplay({
    isCardBlock = false,
    flashCardBottomDisplay = true,
    isLayoutCenter = false,
    isPopoverBlock = false,
    isSearchDialog = false,
    globalDocumentBottomDisplay = false,
    hasBacklinks = true,
    attributeOverride = null,
} = {}) {
    // 硬性门控：闪卡界面受独立开关控制，关闭时无论其他条件如何都不显示
    if (isCardBlock && !flashCardBottomDisplay) {
        return false;
    }
    // 必须是页签文档或悬浮窗才可以通过。防止 Dock 栏的插件渲染 protyle 加载反链
    if (!isLayoutCenter && !isPopoverBlock && !isSearchDialog) {
        return false;
    }

    // 基线：全局开关 + 反链存在性
    let display = globalDocumentBottomDisplay;
    if (display && !hasBacklinks) {
        display = false;
    }

    // 块属性三态覆盖
    if (attributeOverride === "1") {
        display = true;
    } else if (attributeOverride === "-1") {
        display = false;
    }

    return display;
}
