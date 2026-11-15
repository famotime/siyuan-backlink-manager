/**
 * 反链光标追踪与焦点保活服务 (Backlink Cursor Tracker)
 * 职责：
 * 1. 焦点保活：提供 mousedown.preventDefault 锁焦点工具，避免卡片交互导致主编辑器失焦；
 * 2. 选区封闭性校验：校验划词选区是否完全限制在特定反链卡片容器内；
 * 3. 破坏性容器精准外逃逸：针对 NodeTable、NodeCodeBlock、NodeMathBlock 回溯至顶层同级块锚点；
 * 4. 活跃光标与分屏会话绑定：记录最后活跃的 Protyle 编辑器锚点与会话弱引用。
 */

/**
 * 全局或当前宿主暂存的最后活跃光标锚点
 * @type {{ rootId?: string, blockId?: string, protyle?: any, targetTitle?: string, timestamp?: number } | null}
 */
let lastActiveProtyleCursor = null;

/**
 * 分屏/工作区弱引用映射表
 */
const protyleSessionMap = new WeakMap();

/**
 * 防止 mousedown 导致当前焦点/光标丢失
 * @param {Event} event 鼠标事件
 */
export function preventBlurOnMouseDown(event) {
    if (event && typeof event.preventDefault === "function") {
        event.preventDefault();
    }
}

/**
 * 校验选区是否非空且完全位于指定卡片容器元素内部
 * @param {Selection|null} selection 浏览器 Selection 对象
 * @param {HTMLElement|null} cardElement 反链卡片容器元素
 * @returns {boolean}
 */
export function isSelectionInsideCard(selection, cardElement) {
    if (!selection || !cardElement) {
        return false;
    }
    if (selection.isCollapsed) {
        return false;
    }
    const anchorNode = selection.anchorNode;
    const focusNode = selection.focusNode;
    if (!anchorNode || !focusNode) {
        return false;
    }
    const elementNodeType = globalThis.Node?.ELEMENT_NODE || 1;
    const anchorElement = anchorNode.nodeType === elementNodeType ? anchorNode : anchorNode.parentElement;
    const focusElement = focusNode.nodeType === elementNodeType ? focusNode : focusNode.parentElement;

    if (!anchorElement || !focusElement) {
        return false;
    }

    return cardElement.contains(anchorElement) && cardElement.contains(focusElement);
}

/**
 * 获取卡片容器内部选中的纯文本
 * @param {Selection|null} selection 浏览器 Selection 对象
 * @param {HTMLElement|null} cardElement 反链卡片容器元素
 * @returns {string}
 */
export function getSelectedTextInCard(selection, cardElement) {
    if (!isSelectionInsideCard(selection, cardElement)) {
        return "";
    }
    return String(selection?.toString?.() || "").trim();
}

/**
 * 精准逃逸破坏性 AST 容器（表格单元格、代码块、公式块内部），寻找顶层同级块锚点；
 * 常规列表项、引述块保持内部邻接插入。
 * @param {HTMLElement|null} element 光标或落点所在 DOM 元素
 * @returns {string|null} 目标插入基准块 ID
 */
export function escapeContainerToTopBlockId(element) {
    if (!element) {
        return null;
    }

    // 判定是否处于破坏性特殊容器内部
    const specialContainer = element.closest(
        '[data-type="NodeTable"], [data-type="NodeCodeBlock"], [data-type="NodeMathBlock"]'
    );

    // 若为普通段落、列表项段落、引述块段落，保持原位邻接插入
    if (!specialContainer) {
        const closestBlock = element.closest('[data-node-id]');
        return closestBlock?.getAttribute('data-node-id') || null;
    }

    // 处于破坏性特殊容器时，向上回溯至直接隶属于 .protyle-wysiwyg 的外层块
    let current = specialContainer;
    while (current && current.parentElement) {
        if (current.parentElement.classList && current.parentElement.classList.contains('protyle-wysiwyg')) {
            return current.getAttribute('data-node-id');
        }
        current = current.parentElement.closest('[data-node-id]');
    }

    // 若回溯顶层失败，退化为特殊容器自身的 blockId
    return specialContainer.getAttribute('data-node-id') || null;
}

/**
 * 记录最后活跃的 Protyle 光标锚点
 * @param {{ rootId?: string, blockId?: string, protyle?: any, targetTitle?: string }} cursor
 */
export function setLastActiveCursor(cursor) {
    if (!cursor) {
        lastActiveProtyleCursor = null;
        return;
    }
    lastActiveProtyleCursor = {
        rootId: cursor.rootId || "",
        blockId: cursor.blockId || "",
        protyle: cursor.protyle || null,
        targetTitle: cursor.targetTitle || "",
        timestamp: Date.now(),
    };
}

/**
 * 获取当前记录的最后活跃光标
 * @returns {{ rootId?: string, blockId?: string, protyle?: any, targetTitle?: string, timestamp?: number } | null}
 */
export function getLastActiveCursor() {
    return lastActiveProtyleCursor;
}

/**
 * 清除最后活跃光标
 */
export function clearLastActiveCursor() {
    lastActiveProtyleCursor = null;
}

/**
 * 绑定宿主/分屏弱引用
 * @param {object} key 宿主上下文对象（如组件实例）
 * @param {any} protyle Protyle 实例或会话引用
 */
export function bindProtyleSession(key, protyle) {
    if (key && typeof key === "object" && protyle) {
        protyleSessionMap.set(key, protyle);
    }
}

/**
 * 获取绑定的分屏弱引用
 * @param {object} key 宿主上下文对象
 * @returns {any}
 */
export function getBoundProtyleSession(key) {
    if (key && typeof key === "object") {
        return protyleSessionMap.get(key) || null;
    }
    return null;
}

/**
 * 解析当前可用的落点目标信息
 * 优先级：记录的高频活跃光标 -> 绑定的会话 -> 思源主布局活跃 Tab -> 默认文档根节点
 * @param {Object} [options]
 * @param {Document} [options.documentRef]
 * @param {Window} [options.windowRef]
 * @param {string} [options.defaultRootId] 底部面板绑定的默认宿主文档 ID
 * @param {string} [options.defaultTitle]
 * @returns {{ rootId: string, blockId: string, targetTitle: string, protyle: any } | null}
 */
export function resolveActiveLandingTarget({
    documentRef = globalThis.document,
    windowRef = globalThis.window,
    defaultRootId = "",
    defaultTitle = "",
} = {}) {
    // 1. 优先使用最近捕获且有效的光标
    if (lastActiveProtyleCursor && lastActiveProtyleCursor.rootId) {
        return {
            rootId: lastActiveProtyleCursor.rootId,
            blockId: lastActiveProtyleCursor.blockId || "",
            targetTitle: lastActiveProtyleCursor.targetTitle || defaultTitle || "",
            protyle: lastActiveProtyleCursor.protyle || null,
        };
    }

    // 2. 从思源主工作区布局模型中检索当前活跃 Tab
    const center = windowRef?.siyuan?.layout?.center;
    if (center) {
        let activeTab = null;
        const findActiveTab = (node) => {
            if (!node || activeTab) return;
            if (node.headElement && (node.model || node.doc || node.panelElement)) {
                // 检查是否为当前选中的 Tab
                if (node.headElement.classList?.contains?.("item--focus") || node.headElement.classList?.contains?.("item--active")) {
                    activeTab = node;
                    return;
                }
            }
            if (Array.isArray(node.children)) {
                for (const child of node.children) {
                    findActiveTab(child);
                }
            }
        };
        findActiveTab(center);

        if (activeTab) {
            const rootId =
                activeTab.doc?.id ||
                activeTab.model?.editor?.protyle?.block?.rootID ||
                activeTab.model?.protyle?.block?.rootID ||
                activeTab.headElement?.getAttribute?.("data-node-id") ||
                "";
            const title =
                activeTab.title ||
                activeTab.headElement?.querySelector?.(".item__text")?.textContent?.trim?.() ||
                defaultTitle ||
                "";
            const protyle = activeTab.model?.editor?.protyle || activeTab.model?.protyle || null;
            if (rootId) {
                return {
                    rootId,
                    blockId: "",
                    targetTitle: title,
                    protyle,
                };
            }
        }
    }

    // 3. 兜底使用传入的默认宿主文档
    if (defaultRootId) {
        return {
            rootId: defaultRootId,
            blockId: "",
            targetTitle: defaultTitle || "",
            protyle: null,
        };
    }

    return null;
}
