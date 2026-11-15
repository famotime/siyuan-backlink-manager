import test from "node:test";
import assert from "node:assert/strict";
import { CacheManager } from "../src/config/CacheManager.ts";

test("CacheManager.invalidateDocumentBacklinkCaches debounces high-frequency cache deletions", async () => {
    const manager = new CacheManager();
    const docId = "doc-debounce-test";

    // 预填缓存数据
    manager.setBacklinkPanelBaseData(docId, { backlinks: [] }, 60);
    assert.ok(manager.getBacklinkPanelBaseData(docId));

    // 高频连续触发 5 次失效
    manager.invalidateDocumentBacklinkCaches(docId, 60);
    manager.invalidateDocumentBacklinkCaches(docId, 60);
    manager.invalidateDocumentBacklinkCaches(docId, 60);
    manager.invalidateDocumentBacklinkCaches(docId, 60);
    manager.invalidateDocumentBacklinkCaches(docId, 60);

    // 立即检查：因为处于防抖期，缓存未被立即删除
    assert.ok(manager.getBacklinkPanelBaseData(docId));

    // 等待 100ms（超过 60ms 防抖窗口）
    await new Promise((resolve) => setTimeout(resolve, 100));

    // 防抖落地，缓存已被清空
    assert.equal(manager.getBacklinkPanelBaseData(docId), null);
});

test("CacheManager.invalidateDocumentBacklinkCaches isolates different rootIds", async () => {
    const manager = new CacheManager();
    const docA = "doc-a";
    const docB = "doc-b";

    manager.setBacklinkPanelBaseData(docA, { backlinks: [] }, 60);
    manager.setBacklinkPanelBaseData(docB, { backlinks: [] }, 60);

    // 仅对 docA 触发失效
    manager.invalidateDocumentBacklinkCaches(docA, 40);

    await new Promise((resolve) => setTimeout(resolve, 80));

    assert.equal(manager.getBacklinkPanelBaseData(docA), null);
    assert.ok(manager.getBacklinkPanelBaseData(docB));
});
