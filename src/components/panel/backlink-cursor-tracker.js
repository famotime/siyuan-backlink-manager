/**
 * 反链光标追踪与焦点保活服务 (Backlink Cursor Tracker)
 * 职责：
 * 1. 焦点保活：提供 mousedown.preventDefault 锁焦点工具，避免卡片交互导致主编辑器失焦；
 * 2. 选区封闭性校验：校验划词选区是否完全限制在特定反链卡片容器内；
 * 3. 破坏性容器精准外逃逸：针对 NodeTable、NodeCodeBlock、NodeMathBlock 回溯至顶层同级块锚点；
 * 4. 活跃光标与分屏会话绑定：记录最后活跃的 Protyle 编辑器锚点与会话弱引用。
 */

/**
 * 全局或当前宿主暂存的主编辑区最后活跃光标锚点
 * @type {{ rootId?: string, blockId?: string, protyle?: any, targetTitle?: string, timestamp?: number } | null}
 */
let lastActiveProtyleCursor = null;

/**
 * 反链卡片内最后活跃的光标或选区锚点
 * @type {{ cardElement?: any, blockElement?: any, blockId?: string, isCollapsed?: boolean } | null}
 */
let lastActiveCardCursor = null;

export function setLastActiveCardCursor(cursor) {
    lastActiveCardCursor = cursor ? { ...cursor } : null;
}

export function getLastActiveCardCursor() {
    return lastActiveCardCursor;
}

export function clearLastActiveCardCursor() {
    lastActiveCardCursor = null;
}

/**
 * 分屏/工作区弱引用映射表
 */
const protyleSessionMap = new WeakMap();

/**
 * 校验元素是否属于主编辑区 Protyle（严格排除反链面板内部与原生反链 Dock）
 * @param {Element|null} element
 * @returns {boolean}
 */
export function isMainEditorElement(element) {
    if (!element) return false;
    if (element.closest?.(".backlink-panel__area") || element.closest?.(".sy__backlink")) {
        return false;
    }
    return Boolean(element.closest?.(".protyle-wysiwyg") || element.closest?.(".protyle"));
}

/**
 * 将当前光标捕获并暂存：
 * - 处于主编辑区时：更新主编辑区落点光标（防止卡片选区污染落点）；
 * - 处于反链卡片内部时：更新反链卡片源块光标（用于素材提取精准定位）。
 * @param {Window} [windowRef]
 */
export function trackSelectionToActiveCursor(windowRef = globalThis.window) {
    const selection = windowRef?.getSelection?.();
    if (!selection || selection.rangeCount === 0) return;
    const anchorNode = selection.anchorNode;
    if (!anchorNode) return;
    /** @type {any} */
    const el = anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement;
    if (!el) return;

    if (isMainEditorElement(el)) {
        const blockEl = el.closest?.("[data-node-id]");
        const blockId = blockEl ? escapeContainerToTopBlockId(blockEl) : null;
        const protyleEl = el.closest?.(".protyle");
        const rootId =
            protyleEl?.querySelector?.(".protyle-title")?.getAttribute?.("data-node-id") ||
            protyleEl?.querySelector?.(".protyle-background")?.getAttribute?.("data-node-id") ||
            "";

        if (rootId || blockId) {
            setLastActiveCursor({
                rootId,
                blockId: blockId || "",
            });
        }
    } else {
        // 反链卡片区域光标追踪
        const cardEl = el.closest?.(".backlink-card");
        if (cardEl) {
            const blockEl = el.closest?.("[data-node-id]");
            const isDocHeader = blockEl?.classList?.contains?.("list-item__document-name");
            const validBlockEl = isDocHeader ? null : blockEl;
            const blockId = validBlockEl ? (escapeContainerToTopBlockId(validBlockEl) || validBlockEl.getAttribute?.("data-node-id")) : null;

            setLastActiveCardCursor({
                cardElement: cardEl,
                blockElement: validBlockEl || null,
                blockId: blockId || "",
                isCollapsed: Boolean(selection.isCollapsed),
            });
        }
    }
}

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
 * 从反链卡片中精确定位用户光标所在块或选区内容所在的物理块
 * 识别顺序：
 * 1. 划选非空选区 (Slice 模式) -> 取选区锚点所在块 ID 与选中文本；
 * 2. 折叠光标 (Move 模式) -> 取光标停留的物理块 ID；
 * 3. 传入的触发事件目标 (eventTarget) -> 取事件目标所属物理块 ID；
 * 4. 卡片内最近活跃光标 (lastActiveCardCursor) -> 取卡片内最近停靠块 ID；
 * 5. 兜底回退 (fallbackBlockId) -> 默认反链引用块 ID。
 * 
 * @param {Object} [options]
 * @param {HTMLElement|null} [options.cardElement] 反链卡片 li.backlink-card 元素
 * @param {Selection|null} [options.selection]
 * @param {HTMLElement|null} [options.eventTarget]
 * @param {string} [options.fallbackBlockId]
 * @returns {{ sourceBlockId: string, isSlice: boolean, selectedText: string, sourceBlockElement: HTMLElement|null }}
 */
export function resolveCardSourceBlock({
    cardElement = null,
    selection = globalThis?.window?.getSelection?.(),
    eventTarget = null,
    fallbackBlockId = "",
} = {}) {
    const fallback = {
        sourceBlockId: fallbackBlockId || "",
        isSlice: false,
        selectedText: "",
        sourceBlockElement: null,
    };

    if (!cardElement) {
        return fallback;
    }

    // 1. 检查选区切片模式（在当前卡片内划选了文本）
    if (isSelectionInsideCard(selection, cardElement)) {
        const selectedText = getSelectedTextInCard(selection, cardElement);
        if (selectedText) {
            const anchorNode = selection?.anchorNode;
            /** @type {any} */
            const anchorEl = anchorNode?.nodeType === 1 ? anchorNode : anchorNode?.parentElement;
            const blockEl = anchorEl?.closest?.("[data-node-id]");
            const isDocHeader = blockEl?.classList?.contains?.("list-item__document-name");
            const targetEl = isDocHeader ? null : blockEl;
            const blockId = targetEl?.getAttribute?.("data-node-id") || fallbackBlockId;

            return {
                sourceBlockId: blockId,
                isSlice: true,
                selectedText,
                sourceBlockElement: targetEl || null,
            };
        }
    }

    // 2. 检查选区光标折叠模式（光标停留在卡片内某个物理块上）
    if (selection && selection.rangeCount > 0 && selection.isCollapsed) {
        const anchorNode = selection.anchorNode;
        /** @type {any} */
        const anchorEl = anchorNode?.nodeType === 1 ? anchorNode : anchorNode?.parentElement;
        if (anchorEl && cardElement.contains(anchorEl)) {
            const blockEl = anchorEl.closest?.("[data-node-id]");
            const isDocHeader = blockEl?.classList?.contains?.("list-item__document-name");
            if (blockEl && !isDocHeader) {
                const blockId = escapeContainerToTopBlockId(blockEl) || blockEl.getAttribute?.("data-node-id");
                if (blockId) {
                    return {
                        sourceBlockId: blockId,
                        isSlice: false,
                        selectedText: "",
                        sourceBlockElement: blockEl,
                    };
                }
            }
        }
    }

    // 3. 检查触发事件元素（如通过快捷键 Ctrl+Enter 直接在卡片内部块上触发）
    if (eventTarget && cardElement.contains(eventTarget)) {
        /** @type {any} */
        const blockEl = eventTarget.closest?.("[data-node-id]");
        const isDocHeader = blockEl?.classList?.contains?.("list-item__document-name");
        if (blockEl && !isDocHeader) {
            const blockId = escapeContainerToTopBlockId(blockEl) || blockEl.getAttribute?.("data-node-id");
            if (blockId) {
                return {
                    sourceBlockId: blockId,
                    isSlice: false,
                    selectedText: "",
                    sourceBlockElement: blockEl,
                };
            }
        }
    }

    // 4. 检查卡片内最后一次活跃的光标缓存（防止点击按钮时焦点切换导致 selection 丢失）
    if (
        lastActiveCardCursor &&
        lastActiveCardCursor.cardElement === cardElement &&
        lastActiveCardCursor.blockId
    ) {
        return {
            sourceBlockId: lastActiveCardCursor.blockId,
            isSlice: false,
            selectedText: "",
            sourceBlockElement: lastActiveCardCursor.blockElement || null,
        };
    }

    // 5. 兜底回退
    return fallback;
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
 * @param {Window} [options.windowRef]
 * @param {string} [options.defaultRootId] 底部面板绑定的默认宿主文档 ID
 * @param {string} [options.defaultTitle]
 * @returns {{ rootId: string, blockId: string, targetTitle: string, protyle: any } | null}
 */
export function resolveActiveLandingTarget({
    windowRef = globalThis.window,
    defaultRootId = "",
    defaultTitle = "",
} = {}) {
    // 1. 优先使用最近捕获且有效的光标所在文档与块
    if (lastActiveProtyleCursor && lastActiveProtyleCursor.rootId) {
        return {
            rootId: lastActiveProtyleCursor.rootId,
            blockId: lastActiveProtyleCursor.blockId || "",
            targetTitle: lastActiveProtyleCursor.targetTitle || defaultTitle || "",
            protyle: lastActiveProtyleCursor.protyle || null,
        };
    }

    // 2. 其次使用传入的默认宿主文档根 ID
    if (defaultRootId) {
        return {
            rootId: defaultRootId,
            blockId: "",
            targetTitle: defaultTitle || "",
            protyle: null,
        };
    }

    // 2. 从思源主工作区布局模型中检索当前活跃 Tab
    const siyuanApp = /** @type {any} */ (windowRef)?.siyuan;
    const center = siyuanApp?.layout?.center;
    if (center) {
        /** @type {any} */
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
