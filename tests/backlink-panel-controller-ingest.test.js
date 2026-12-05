import test from "node:test";
import assert from "node:assert/strict";
import { performMaterialIngest } from "../src/components/panel/backlink-panel-controller-ingest.js";
import { timeCapsuleUndoManager } from "../src/service/backlink/time-capsule-undo-manager.ts";
import { clearLastActiveCursor, setLastActiveCursor } from "../src/components/panel/backlink-cursor-tracker.js";

test("performMaterialIngest blocks when documentGroup or sourceBlockId is missing", async () => {
    let msg = "";
    const res1 = await performMaterialIngest({
        documentGroup: null,
        showMessageFn: (m) => { msg = m; },
    });
    assert.equal(res1.success, false);
    assert.equal(res1.reason, "INVALID_GROUP");

    const res2 = await performMaterialIngest({
        documentGroup: { documentId: "" },
        showMessageFn: (m) => { msg = m; },
    });
    assert.equal(res2.success, false);
    assert.equal(res2.reason, "NO_SOURCE_BLOCK");
});

test("performMaterialIngest blocks when workspace has no target document", async () => {
    clearLastActiveCursor();
    let msg = "";
    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-doc-1",
            activeBacklink: { backlinkBlock: { id: "src-b-1" } },
        },
        state: { rootId: "" },
        windowRef: {},
        showMessageFn: (m) => { msg = m; },
    });
    assert.equal(res.success, false);
    assert.equal(res.reason, "NO_TARGET_DOC");
    assert.ok(msg.includes("请先在工作区打开目标写作文档"));
});

test("performMaterialIngest executes slice mode when selection is inside card", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-doc-1",
        blockId: "target-anchor-1",
        targetTitle: "写作主文档",
    });

    let snackbarCalled = false;
    let snackbarMsg = "";
    timeCapsuleUndoManager.clearUndoStack();

    // 构造模拟卡片与选区
    const mockCard = {
        contains: () => true,
    };
    const mockSelection = {
        isCollapsed: false,
        anchorNode: { parentElement: mockCard, nodeType: 3 },
        focusNode: { parentElement: mockCard, nodeType: 3 },
        toString: () => "核心选区观点",
    };

    const mockApi = {
        getBlockKramdown: async () => ({
            kramdown: "前置 核心选区观点 后置{: id='src-b-1'}",
        }),
        insertBlock: async () => ({
            newBlockId: "new-slice-block-1",
            transactions: [],
        }),
        updateBlock: async () => true,
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-doc-1",
            activeBacklink: { backlinkBlock: { id: "src-b-1" } },
        },
        documentLiElement: mockCard,
        state: { rootId: "target-doc-1" },
        windowRef: {
            getSelection: () => mockSelection,
        },
        onShowSnackbar: (m) => {
            snackbarCalled = true;
            snackbarMsg = m;
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "slice");
    assert.equal(res.newBlockId, "new-slice-block-1");
    assert.equal(snackbarCalled, true);
    assert.ok(snackbarMsg.includes("提取选中片段"));

    // 验证撤销栈中已记录该事务
    assert.equal(timeCapsuleUndoManager.getUndoStack().length, 1);
    assert.equal(timeCapsuleUndoManager.peekUndoRecord()?.type, "slice");
});

test("performMaterialIngest triggers cascade dialog when heading has child blocks", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-doc-1",
        blockId: "target-anchor-1",
    });

    let cascadeDialogTriggered = false;
    let receivedChildrenCount = 0;
    timeCapsuleUndoManager.clearUndoStack();

    const mockApi = {
        getHeadingChildrenIDs: async () => ["sub-1", "sub-2", "sub-3"],
        moveBlock: async () => true,
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-doc-1",
            activeBacklink: { backlinkBlock: { id: "heading-b-1" } },
        },
        documentLiElement: { contains: () => false },
        state: { rootId: "target-doc-1" },
        windowRef: {
            getSelection: () => ({ isCollapsed: true }),
        },
        onShowCascadeDialog: (payload) => {
            cascadeDialogTriggered = true;
            receivedChildrenCount = payload.childrenCount;
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "move_pending_dialog");
    assert.equal(cascadeDialogTriggered, true);
    assert.equal(receivedChildrenCount, 3);
});

test("performMaterialIngest executes direct moveBlock when block has no cascade children", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-doc-1",
        blockId: "target-anchor-1",
    });

    timeCapsuleUndoManager.clearUndoStack();
    let moveCalledWith = null;

    const mockApi = {
        getHeadingChildrenIDs: async () => [],
        moveBlock: async (id, prevId, parentId) => {
            moveCalledWith = { id, prevId, parentId };
            return true;
        },
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-doc-1",
            activeBacklink: { backlinkBlock: { id: "leaf-block-1" } },
        },
        documentLiElement: { contains: () => false },
        state: { rootId: "target-doc-1" },
        windowRef: {
            getSelection: () => ({ isCollapsed: true }),
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "move");
    assert.equal(moveCalledWith?.id, "leaf-block-1");
    assert.equal(timeCapsuleUndoManager.getUndoStack().length, 1);
});

test("performMaterialIngest falls back to target document tail without polluting from card selection", async () => {
    clearLastActiveCursor();
    // 模拟无活跃光标场景

    let insertedPreviousId = null;
    let insertedParentId = null;

    const mockApi = {
        getChildBlocks: async (rootId) => {
            if (rootId === "target-main-doc") {
                return [
                    { id: "main-b1" },
                    { id: "main-tail-block" },
                ];
            }
            return [];
        },
        getBlockKramdown: async () => ({
            kramdown: "反链文档里的内容{: id='src-card-block'}",
        }),
        insertBlock: async (dataType, data, prevId, parentId) => {
            insertedPreviousId = prevId;
            insertedParentId = parentId;
            return {
                newBlockId: "newly-inserted-to-main",
                transactions: [],
            };
        },
        updateBlock: async () => true,
    };

    // 选区位于反链卡片内部
    const mockCard = { contains: () => true };
    const mockSelection = {
        isCollapsed: false,
        anchorNode: { parentElement: mockCard, nodeType: 3 },
        focusNode: { parentElement: mockCard, nodeType: 3 },
        toString: () => "被抽取的段落",
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-backlink-doc",
            activeBacklink: { backlinkBlock: { id: "src-card-block" } },
        },
        documentLiElement: mockCard,
        state: { rootId: "target-main-doc" },
        windowRef: {
            getSelection: () => mockSelection,
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    // 关键断言：落点前序块必须是目标主文档的末尾块 main-tail-block，绝不能是反链块 src-card-block！
    assert.equal(insertedPreviousId, "main-tail-block");
    assert.notEqual(insertedPreviousId, "src-card-block");
});

test("performMaterialIngest moves cursor context block instead of link block when cursor is at context block", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-main-doc",
        blockId: "main-cursor-anchor",
    });

    let movedBlockId = null;
    let movedPreviousId = null;

    const mockApi = {
        getHeadingChildrenIDs: async () => [],
        moveBlock: async (id, prevId) => {
            movedBlockId = id;
            movedPreviousId = prevId;
            return true;
        },
    };

    // 构造包含链接块与上下文块的卡片
    const contextBlockElement = {
        nodeType: 1,
        getAttribute: (attr) => (attr === "data-node-id" ? "context-block-target" : null),
        closest: (selector) => {
            if (selector === "[data-node-id]") return contextBlockElement;
            return null;
        },
        classList: { contains: () => false, add: () => {} },
        style: {},
    };

    const mockCard = {
        nodeType: 1,
        contains: (node) => node === contextBlockElement,
        classList: { add: () => {} },
        style: {},
    };

    // 浏览器选区：折叠光标停留在 contextBlockElement
    const collapsedSelection = {
        rangeCount: 1,
        isCollapsed: true,
        anchorNode: contextBlockElement,
        focusNode: contextBlockElement,
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-backlink-doc",
            activeBacklink: { backlinkBlock: { id: "link-block-default" } },
        },
        documentLiElement: mockCard,
        state: { rootId: "target-main-doc" },
        windowRef: {
            getSelection: () => collapsedSelection,
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "move");
    // 关键断言：移动的必须是光标所在的 context-block-target，而不是默认的 link-block-default！
    assert.equal(movedBlockId, "context-block-target");
    assert.notEqual(movedBlockId, "link-block-default");
    // 落点必须是主文档光标
    assert.equal(movedPreviousId, "main-cursor-anchor");
});

test("performMaterialIngest slices from context block when text is selected within context block", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-main-doc",
        blockId: "main-cursor-anchor",
    });

    let kramdownRequestedBlockId = null;

    const contextBlockElement = {
        nodeType: 1,
        getAttribute: (attr) => (attr === "data-node-id" ? "context-block-selected" : null),
        closest: (selector) => {
            if (selector === "[data-node-id]") return contextBlockElement;
            return null;
        },
        classList: { contains: () => false, add: () => {} },
        style: {},
    };

    const mockCard = {
        nodeType: 1,
        contains: (node) => node === contextBlockElement,
        classList: { add: () => {} },
        style: {},
    };

    const sliceSelection = {
        rangeCount: 1,
        isCollapsed: false,
        anchorNode: contextBlockElement,
        focusNode: contextBlockElement,
        toString: () => "上下文中的部分重点",
    };

    const mockApi = {
        getBlockKramdown: async (blockId) => {
            kramdownRequestedBlockId = blockId;
            return {
                kramdown: "段落开头 上下文中的部分重点 段落结尾{: id='context-block-selected'}",
            };
        },
        insertBlock: async () => ({
            newBlockId: "new-slice-123",
            transactions: [],
        }),
        updateBlock: async () => true,
    };

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-backlink-doc",
            activeBacklink: { backlinkBlock: { id: "link-block-default" } },
        },
        documentLiElement: mockCard,
        state: { rootId: "target-main-doc" },
        windowRef: {
            getSelection: () => sliceSelection,
        },
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "slice");
    // 关键断言：获取 Kramdown 扣除文字的源块必须是用户划选的 context-block-selected，绝不是 link-block-default！
    assert.equal(kramdownRequestedBlockId, "context-block-selected");
    assert.notEqual(kramdownRequestedBlockId, "link-block-default");
});

test("performMaterialIngest forwards headingTitle to cascade dialog and records undo on extractTitleOnly", async () => {
    clearLastActiveCursor();
    setLastActiveCursor({
        rootId: "target-doc-1",
        blockId: "target-anchor-1",
    });
    timeCapsuleUndoManager.clearUndoStack();

    let capturedDialog = null;
    let snackbarCount = 0;

    const res = await performMaterialIngest({
        documentGroup: {
            documentId: "src-doc-1",
            activeBacklink: { backlinkBlock: { id: "heading-b-1", content: "重要章节标题" } },
        },
        documentLiElement: { contains: () => false },
        state: { rootId: "target-doc-1" },
        windowRef: { getSelection: () => ({ isCollapsed: true }) },
        onShowCascadeDialog: (payload) => {
            capturedDialog = payload;
        },
        onShowSnackbar: () => {
            snackbarCount += 1;
        },
        apiOverrides: {
            getHeadingChildrenIDs: async () => ["c1", "c2"],
            getBlockKramdown: async () => ({ kramdown: "## 重要章节标题{: id='heading-b-1'}" }),
            insertBlock: async () => ({ newBlockId: "new-title-only-1", transactions: [] }),
            updateBlock: async () => true,
        },
    });

    assert.equal(res.mode, "move_pending_dialog");
    assert.equal(capturedDialog.headingTitle, "重要章节标题");
    await capturedDialog.onExtractTitleOnly();
    assert.equal(snackbarCount, 1);
    assert.equal(timeCapsuleUndoManager.getUndoStack().length, 1);
});
