import test from "node:test";
import assert from "node:assert/strict";
import {
    preventBlurOnMouseDown,
    isSelectionInsideCard,
    getSelectedTextInCard,
    escapeContainerToTopBlockId,
    setLastActiveCursor,
    getLastActiveCursor,
    clearLastActiveCursor,
    bindProtyleSession,
    getBoundProtyleSession,
    resolveActiveLandingTarget,
    isMainEditorElement,
    trackSelectionToActiveCursor,
    resolveCardSourceBlock,
    setLastActiveCardCursor,
    getLastActiveCardCursor,
    clearLastActiveCardCursor,
} from "../src/components/panel/backlink-cursor-tracker.js";

// 辅助轻量 DOM 模拟节点工厂
function createMockElement({
    tagName = "div",
    attributes = {},
    classList = [],
    parentElement = null,
} = {}) {
    const el = {
        tagName: tagName.toUpperCase(),
        nodeType: 1,
        attributes: { ...attributes },
        classList: {
            _classes: new Set(classList),
            contains(cls) {
                return this._classes.has(cls);
            },
            add(cls) {
                this._classes.add(cls);
            },
        },
        parentElement,
        children: [],
        getAttribute(name) {
            return this.attributes[name] !== undefined ? this.attributes[name] : null;
        },
        setAttribute(name, val) {
            this.attributes[name] = String(val);
        },
        closest(selector) {
            let curr = this;
            while (curr) {
                if (matchesSelector(curr, selector)) {
                    return curr;
                }
                curr = curr.parentElement;
            }
            return null;
        },
        contains(child) {
            if (!child) return false;
            if (child === this) return true;
            let curr = child;
            while (curr) {
                if (curr === this) return true;
                curr = curr.parentElement;
            }
            return false;
        },
    };
    if (parentElement && parentElement.children) {
        parentElement.children.push(el);
    }
    return el;
}

function matchesSelector(el, selector) {
    const parts = selector.split(",").map((s) => s.trim());
    for (const part of parts) {
        if (part.startsWith(".") && el.classList.contains(part.slice(1))) {
            return true;
        }
        const attrMatch = part.match(/^\[([a-zA-Z0-9_-]+)(?:="([^"]+)")?\]$/);
        if (attrMatch) {
            const attrName = attrMatch[1];
            const attrVal = attrMatch[2];
            if (attrVal !== undefined) {
                if (el.getAttribute(attrName) === attrVal) return true;
            } else {
                if (el.getAttribute(attrName) !== null) return true;
            }
        }
    }
    return false;
}

test("preventBlurOnMouseDown calls preventDefault on valid event", () => {
    let prevented = false;
    const evt = {
        preventDefault() {
            prevented = true;
        },
    };
    preventBlurOnMouseDown(evt);
    assert.equal(prevented, true);

    // 空事件不报错
    assert.doesNotThrow(() => preventBlurOnMouseDown(null));
});

test("isSelectionInsideCard validates selection container boundaries correctly", () => {
    const card = createMockElement({ tagName: "div", classList: ["backlink-card"] });
    const innerPara = createMockElement({ tagName: "p", parentElement: card });
    const outerDiv = createMockElement({ tagName: "div" });

    // 1. 空参数校验
    assert.equal(isSelectionInsideCard(null, card), false);
    assert.equal(isSelectionInsideCard({ isCollapsed: false }, null), false);

    // 2. 折叠选区 (光标未划选文字)
    assert.equal(
        isSelectionInsideCard(
            { isCollapsed: true, anchorNode: innerPara, focusNode: innerPara },
            card
        ),
        false
    );

    // 3. 选区完全在卡片内
    assert.equal(
        isSelectionInsideCard(
            { isCollapsed: false, anchorNode: innerPara, focusNode: innerPara },
            card
        ),
        true
    );

    // 4. 选区节点为文本节点（测试 parentElement 校验）
    const textNode = { nodeType: 3, parentElement: innerPara };
    assert.equal(
        isSelectionInsideCard(
            { isCollapsed: false, anchorNode: textNode, focusNode: textNode },
            card
        ),
        true
    );

    // 5. 选区跨出卡片外部
    assert.equal(
        isSelectionInsideCard(
            { isCollapsed: false, anchorNode: innerPara, focusNode: outerDiv },
            card
        ),
        false
    );
});

test("getSelectedTextInCard extracts trimmed text only when selection is inside card", () => {
    const card = createMockElement({ tagName: "div" });
    const p = createMockElement({ tagName: "p", parentElement: card });
    const outerP = createMockElement({ tagName: "p" });

    const validSelection = {
        isCollapsed: false,
        anchorNode: p,
        focusNode: p,
        toString: () => "  精选观点片段  \n",
    };
    assert.equal(getSelectedTextInCard(validSelection, card), "精选观点片段");

    const invalidSelection = {
        isCollapsed: false,
        anchorNode: outerP,
        focusNode: p,
        toString: () => "跨出卡片的文字",
    };
    assert.equal(getSelectedTextInCard(invalidSelection, card), "");
});

test("escapeContainerToTopBlockId accurately escapes destructive containers while keeping normal blocks", () => {
    // 搭建 DOM 结构：
    // .protyle-wysiwyg
    //   ├── block-p1 [data-node-id="p-1", data-type="NodeParagraph"]
    //   ├── block-list [data-node-id="list-1", data-type="NodeList"]
    //   │     └── block-li [data-node-id="item-1", data-type="NodeListItem"]
    //   │           └── block-li-p [data-node-id="item-p", data-type="NodeParagraph"]
    //   ├── block-table [data-node-id="table-1", data-type="NodeTable"]
    //   │     └── cell [data-node-id="cell-1"]
    //   │           └── cell-span
    //   └── block-code [data-node-id="code-1", data-type="NodeCodeBlock"]
    //         └── code-line [data-node-id="line-1"]
    const wysiwyg = createMockElement({ classList: ["protyle-wysiwyg"] });

    const p1 = createMockElement({
        attributes: { "data-node-id": "p-1", "data-type": "NodeParagraph" },
        parentElement: wysiwyg,
    });

    const list = createMockElement({
        attributes: { "data-node-id": "list-1", "data-type": "NodeList" },
        parentElement: wysiwyg,
    });
    const li = createMockElement({
        attributes: { "data-node-id": "item-1", "data-type": "NodeListItem" },
        parentElement: list,
    });
    const liP = createMockElement({
        attributes: { "data-node-id": "item-p", "data-type": "NodeParagraph" },
        parentElement: li,
    });

    const table = createMockElement({
        attributes: { "data-node-id": "table-1", "data-type": "NodeTable" },
        parentElement: wysiwyg,
    });
    const cell = createMockElement({
        attributes: { "data-node-id": "cell-1" },
        parentElement: table,
    });
    const cellSpan = createMockElement({
        parentElement: cell,
    });

    const code = createMockElement({
        attributes: { "data-node-id": "code-1", "data-type": "NodeCodeBlock" },
        parentElement: wysiwyg,
    });
    const codeLine = createMockElement({
        attributes: { "data-node-id": "line-1" },
        parentElement: code,
    });

    // 1. 空元素校验
    assert.equal(escapeContainerToTopBlockId(null), null);

    // 2. 普通正文段落，保持自身 blockId
    assert.equal(escapeContainerToTopBlockId(p1), "p-1");

    // 3. 列表项内部段落，非破坏性容器，保持原位邻接插入
    assert.equal(escapeContainerToTopBlockId(liP), "item-p");

    // 4. 表格单元格内部，逃逸至顶层表格块 table-1
    assert.equal(escapeContainerToTopBlockId(cellSpan), "table-1");
    assert.equal(escapeContainerToTopBlockId(cell), "table-1");

    // 5. 代码块行内，逃逸至顶层代码块 code-1
    assert.equal(escapeContainerToTopBlockId(codeLine), "code-1");
});

test("cursor and session tracker state management", () => {
    clearLastActiveCursor();
    assert.equal(getLastActiveCursor(), null);

    setLastActiveCursor({
        rootId: "doc-target-1",
        blockId: "block-100",
        targetTitle: "写作主文档",
    });

    const cur = getLastActiveCursor();
    assert.equal(cur?.rootId, "doc-target-1");
    assert.equal(cur?.blockId, "block-100");
    assert.equal(cur?.targetTitle, "写作主文档");

    clearLastActiveCursor();
    assert.equal(getLastActiveCursor(), null);

    // 弱引用会话绑定
    const sessionOwner = {};
    const mockProtyle = { id: "protyle-inst-1" };
    bindProtyleSession(sessionOwner, mockProtyle);
    assert.equal(getBoundProtyleSession(sessionOwner), mockProtyle);
    assert.equal(getBoundProtyleSession({}), null);
});

test("resolveActiveLandingTarget prioritizes active cursor over layout tab and default root", () => {
    clearLastActiveCursor();

    // 1. 优先使用记录的活跃光标
    setLastActiveCursor({
        rootId: "doc-cursor-1",
        blockId: "b-cursor-1",
        targetTitle: "光标文档",
    });
    const target1 = resolveActiveLandingTarget({ defaultRootId: "doc-default" });
    assert.equal(target1?.rootId, "doc-cursor-1");
    assert.equal(target1?.blockId, "b-cursor-1");
    assert.equal(target1?.targetTitle, "光标文档");

    // 2. 清除光标后，未指定 defaultRootId 时，从 window.siyuan.layout.center 检索活跃 Tab
    clearLastActiveCursor();
    const mockWindow = {
        siyuan: {
            layout: {
                center: {
                    children: [
                        {
                            headElement: {
                                classList: {
                                    contains: (cls) => cls === "item--focus",
                                },
                                getAttribute: () => "doc-tab-active",
                                querySelector: () => ({ textContent: "当前活动页签" }),
                            },
                            doc: { id: "doc-tab-active" },
                            title: "当前活动页签",
                            model: {
                                editor: {
                                    protyle: { id: "protyle-tab" },
                                },
                            },
                        },
                    ],
                },
            },
        },
    };

    const target2 = resolveActiveLandingTarget({
        windowRef: mockWindow,
    });
    assert.equal(target2?.rootId, "doc-tab-active");
    assert.equal(target2?.targetTitle, "当前活动页签");

    // 3. 显式指定 defaultRootId 时，优先锚定当前宿主文档
    const target3 = resolveActiveLandingTarget({
        windowRef: mockWindow,
        defaultRootId: "doc-default",
        defaultTitle: "默认文档",
    });
    assert.equal(target3?.rootId, "doc-default");
    assert.equal(target3?.targetTitle, "默认文档");

    // 4. 全空时返回 null
    const target4 = resolveActiveLandingTarget({ windowRef: {} });
    assert.equal(target4, null);
});

test("isMainEditorElement excludes backlink panel elements and includes protyle wysiwyg", () => {
    const area = createMockElement({ classList: ["backlink-panel__area"] });
    const cardInside = createMockElement({ classList: ["backlink-card"], parentElement: area });
    const wysiwyg = createMockElement({ classList: ["protyle-wysiwyg"] });
    const pInsideWysiwyg = createMockElement({ attributes: { "data-node-id": "p-1" }, parentElement: wysiwyg });

    assert.equal(isMainEditorElement(cardInside), false);
    assert.equal(isMainEditorElement(pInsideWysiwyg), true);
    assert.equal(isMainEditorElement(null), false);
});

test("resolveCardSourceBlock accurately locates cursor block or selected block instead of hardcoding fallback link block", () => {
    clearLastActiveCardCursor();

    const card = createMockElement({ classList: ["backlink-card"] });
    const docItem = createMockElement({
        classList: ["b3-list-item", "list-item__document-name"],
        attributes: { "data-node-id": "doc-1", "data-backlink-block-id": "link-block-0" },
        parentElement: card,
    });
    const editor = createMockElement({ classList: ["backlink-document-editor"], parentElement: card });
    const wysiwyg = createMockElement({ classList: ["protyle-wysiwyg"], parentElement: editor });
    const p1Link = createMockElement({ attributes: { "data-node-id": "link-block-0" }, parentElement: wysiwyg });
    const p2Context = createMockElement({ attributes: { "data-node-id": "context-block-2" }, parentElement: wysiwyg });
    const p3Context = createMockElement({ attributes: { "data-node-id": "context-block-3" }, parentElement: wysiwyg });

    // 1. 划选选区位于 context-block-3：应识别为切片模式，源块为 context-block-3
    const sliceSelection = {
        isCollapsed: false,
        anchorNode: p3Context,
        focusNode: p3Context,
        toString: () => "划选的上下文文字",
    };
    const res1 = resolveCardSourceBlock({
        cardElement: card,
        selection: sliceSelection,
        fallbackBlockId: "link-block-0",
    });
    assert.equal(res1.isSlice, true);
    assert.equal(res1.sourceBlockId, "context-block-3");
    assert.equal(res1.selectedText, "划选的上下文文字");
    assert.equal(res1.sourceBlockElement, p3Context);

    // 2. 光标折叠停留在 context-block-2：应识别为整块移动模式，源块为 context-block-2（绝不是 link-block-0）
    const collapsedSelection = {
        rangeCount: 1,
        isCollapsed: true,
        anchorNode: p2Context,
        focusNode: p2Context,
    };
    const res2 = resolveCardSourceBlock({
        cardElement: card,
        selection: collapsedSelection,
        fallbackBlockId: "link-block-0",
    });
    assert.equal(res2.isSlice, false);
    assert.equal(res2.sourceBlockId, "context-block-2");
    assert.equal(res2.sourceBlockElement, p2Context);

    // 3. 通过 eventTarget 触发（如在 context-block-2 按快捷键）
    const res3 = resolveCardSourceBlock({
        cardElement: card,
        selection: null,
        eventTarget: p2Context,
        fallbackBlockId: "link-block-0",
    });
    assert.equal(res3.isSlice, false);
    assert.equal(res3.sourceBlockId, "context-block-2");

    // 4. 无任何光标与选区：平滑兜底为 link-block-0
    const res4 = resolveCardSourceBlock({
        cardElement: card,
        selection: null,
        eventTarget: null,
        fallbackBlockId: "link-block-0",
    });
    assert.equal(res4.isSlice, false);
    assert.equal(res4.sourceBlockId, "link-block-0");
});
