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
