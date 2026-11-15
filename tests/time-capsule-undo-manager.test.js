import test from "node:test";
import assert from "node:assert/strict";
import {
    TimeCapsuleUndoManager,
    registerUndoCacheInvalidator,
    getUndoCacheInvalidator,
} from "../src/service/backlink/time-capsule-undo-manager.ts";

test("TimeCapsuleUndoManager handles stack push, peek, pop and clear", () => {
    const manager = new TimeCapsuleUndoManager();
    manager.clearUndoStack();

    assert.equal(manager.peekUndoRecord(), null);
    assert.equal(manager.popUndoRecord(), null);
    assert.equal(manager.getUndoStack().length, 0);

    const record1 = {
        id: "tx-1",
        type: "slice",
        timestamp: 1000,
        sourceRootId: "doc-src-1",
        targetRootId: "doc-target-1",
        blockId: "block-new-1",
    };

    const record2 = {
        id: "tx-2",
        type: "move",
        timestamp: 2000,
        sourceRootId: "doc-src-2",
        targetRootId: "doc-target-2",
        blockId: "block-moved-2",
    };

    manager.pushUndoRecord(record1);
    manager.pushUndoRecord(record2);

    assert.equal(manager.getUndoStack().length, 2);
    assert.equal(manager.peekUndoRecord()?.id, "tx-2");

    const popped = manager.popUndoRecord();
    assert.equal(popped?.id, "tx-2");
    assert.equal(manager.getUndoStack().length, 1);
    assert.equal(manager.peekUndoRecord()?.id, "tx-1");

    manager.clearUndoStack();
    assert.equal(manager.getUndoStack().length, 0);
});

test("TimeCapsuleUndoManager detects dirty blocks accurately", async () => {
    const manager = new TimeCapsuleUndoManager();

    const record = {
        id: "tx-dirty-check",
        type: "slice",
        timestamp: 1000,
        sourceRootId: "doc-1",
        targetRootId: "doc-2",
        blockId: "b-new",
        targetBlockInitialUpdated: "20261115100000",
        originalData: {
            srcBlockId: "b-src",
            originalKramdown: "原文",
            insertedBlockId: "b-new",
            wasDeleted: false,
        },
    };

    // 1. 时间戳一致，未被二次修改
    const cleanCheck = await manager.checkIsDirty(record, async () => "20261115100000");
    assert.equal(cleanCheck, false);

    // 2. 时间戳不一致，已被用户二次编辑输入
    const dirtyCheck = await manager.checkIsDirty(record, async () => "20261115100500");
    assert.equal(dirtyCheck, true);

    // 3. 缺少初始时间戳时默认判定未脏
    const noInitialRecord = { ...record, targetBlockInitialUpdated: undefined };
    const noInitCheck = await manager.checkIsDirty(noInitialRecord, async () => "20261115100500");
    assert.equal(noInitCheck, false);
});

test("TimeCapsuleUndoManager rollbacks slice record and respects dirty check", async () => {
    const manager = new TimeCapsuleUndoManager();
    manager.clearUndoStack();

    let deletedBlockId = null;
    let updatedBlockPayload = null;

    const mockApi = {
        deleteBlock: async (id) => {
            deletedBlockId = id;
            return true;
        },
        updateBlock: async (dataType, data, id) => {
            updatedBlockPayload = { dataType, data, id };
            return true;
        },
    };

    const sliceRecord = {
        id: "tx-slice-rollback",
        type: "slice",
        timestamp: Date.now(),
        sourceRootId: "doc-src",
        targetRootId: "doc-target",
        blockId: "inserted-1",
        targetBlockInitialUpdated: "20261115100000",
        originalData: {
            srcBlockId: "src-block-1",
            originalKramdown: "完整原文{: id='src-block-1'}",
            insertedBlockId: "inserted-1",
            wasDeleted: false,
        },
    };

    // 1. 脏数据拦截测试：当前时间戳被改动，阻断回滚
    const dirtyRes = await manager.rollback(sliceRecord, {
        getUpdatedFn: async () => "20261115100200", // 已变更
        apiOverrides: mockApi,
    });
    assert.equal(dirtyRes.success, false);
    assert.equal(dirtyRes.isDirty, true);
    assert.equal(deletedBlockId, null);

    // 2. 强行回滚测试：设置 force: true，执行恢复原块与删除新块
    const forceRes = await manager.rollback(sliceRecord, {
        force: true,
        getUpdatedFn: async () => "20261115100200",
        apiOverrides: mockApi,
    });
    assert.equal(forceRes.success, true);
    assert.equal(deletedBlockId, "inserted-1");
    assert.equal(updatedBlockPayload?.id, "src-block-1");
    assert.equal(updatedBlockPayload?.data, "完整原文{: id='src-block-1'}");
});

test("TimeCapsuleUndoManager rollbacks full-deletion slice and move records", async () => {
    const manager = new TimeCapsuleUndoManager();
    manager.clearUndoStack();

    let insertedKramdown = null;
    let deletedId = null;
    let movedArgs = null;

    const mockApi = {
        insertBlock: async (dataType, data, prevId, parentId) => {
            insertedKramdown = { dataType, data, prevId, parentId };
            return { newBlockId: "restored-src", transactions: [] };
        },
        deleteBlock: async (id) => {
            deletedId = id;
            return true;
        },
        moveBlock: async (id, prevId, parentId) => {
            movedArgs = { id, prevId, parentId };
            return true;
        },
    };

    // 1. 全选抽空后删除原块的回滚（wasDeleted: true）
    const fullDelRecord = {
        id: "tx-fulldel",
        type: "slice",
        timestamp: Date.now(),
        sourceRootId: "doc-s",
        targetRootId: "doc-t",
        blockId: "ins-2",
        originalData: {
            srcBlockId: "src-2",
            originalKramdown: "原整块全部内容{: id='src-2'}",
            insertedBlockId: "ins-2",
            wasDeleted: true,
            srcPreviousId: "prev-orig",
            srcParentId: "parent-orig",
        },
    };

    const res1 = await manager.rollback(fullDelRecord, { apiOverrides: mockApi });
    assert.equal(res1.success, true);
    assert.equal(deletedId, "ins-2");
    assert.equal(insertedKramdown?.data, "原整块全部内容{: id='src-2'}");
    assert.equal(insertedKramdown?.prevId, "prev-orig");

    // 2. 整块物理移动的回滚
    const moveRecord = {
        id: "tx-move",
        type: "move",
        timestamp: Date.now(),
        sourceRootId: "doc-s",
        targetRootId: "doc-t",
        blockId: "moved-block-1",
        moveData: {
            srcPreviousId: "orig-prev",
            srcParentId: "orig-parent",
        },
    };

    const res2 = await manager.rollback(moveRecord, { apiOverrides: mockApi });
    assert.equal(res2.success, true);
    assert.equal(movedArgs?.id, "moved-block-1");
    assert.equal(movedArgs?.prevId, "orig-prev");
    assert.equal(movedArgs?.parentId, "orig-parent");
});

test("TimeCapsuleUndoManager undoLatest operates on top of stack and pops on success", async () => {
    const manager = new TimeCapsuleUndoManager();
    manager.clearUndoStack();

    let deleted = null;
    const mockApi = {
        deleteBlock: async (id) => {
            deleted = id;
            return true;
        },
        updateBlock: async () => true,
    };

    manager.pushUndoRecord({
        id: "tx-top",
        type: "slice",
        timestamp: Date.now(),
        sourceRootId: "doc-1",
        targetRootId: "doc-2",
        blockId: "new-b",
        originalData: {
            srcBlockId: "orig-b",
            originalKramdown: "content",
            insertedBlockId: "new-b",
            wasDeleted: false,
        },
    });

    assert.equal(manager.getUndoStack().length, 1);

    const res = await manager.undoLatest({ apiOverrides: mockApi });
    assert.equal(res.success, true);
    assert.equal(deleted, "new-b");
    assert.equal(manager.getUndoStack().length, 0);

    // 再次调用时，栈为空
    const emptyRes = await manager.undoLatest();
    assert.equal(emptyRes.success, false);
});

test("TimeCapsuleUndoManager triggers cache invalidator on successful rollback", async () => {
    const manager = new TimeCapsuleUndoManager();
    const invalidatedRoots = [];
    registerUndoCacheInvalidator((rootId) => {
        invalidatedRoots.push(rootId);
    });

    const mockApi = {
        deleteBlock: async () => true,
        updateBlock: async () => true,
    };

    const record = {
        id: "tx-cache-test",
        type: "slice",
        timestamp: Date.now(),
        sourceRootId: "doc-source-abc",
        targetRootId: "doc-target-xyz",
        blockId: "new-b",
        originalData: {
            srcBlockId: "src-b",
            originalKramdown: "content",
            insertedBlockId: "new-b",
            wasDeleted: false,
        },
    };

    const res = await manager.rollback(record, { apiOverrides: mockApi });
    assert.equal(res.success, true);
    assert.deepEqual(invalidatedRoots, ["doc-source-abc", "doc-target-xyz"]);

    registerUndoCacheInvalidator(null);
    assert.equal(getUndoCacheInvalidator(), null);
});
