import test from "node:test";
import assert from "node:assert/strict";

import { resolveBacklinkBottomPanelDisplay } from "../src/service/plugin/document-bottom-display.js";

test("非法宿主位置为硬性门控，属性覆盖无法挽救", () => {
    const result = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: false,
        isPopoverBlock: false,
        isSearchDialog: false,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
        attributeOverride: "1",
    });
    assert.equal(result, false);
});

test("闪卡宿主 + 未开启闪卡显示为硬性门控", () => {
    const result = resolveBacklinkBottomPanelDisplay({
        isCardBlock: true,
        flashCardBottomDisplay: false,
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
        attributeOverride: "1",
    });
    assert.equal(result, false);
});

test("闪卡宿主 + 开启闪卡显示时回落到基线判定", () => {
    const enabled = resolveBacklinkBottomPanelDisplay({
        isCardBlock: true,
        flashCardBottomDisplay: true,
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
    });
    const disabled = resolveBacklinkBottomPanelDisplay({
        isCardBlock: true,
        flashCardBottomDisplay: true,
        isLayoutCenter: true,
        globalDocumentBottomDisplay: false,
        hasBacklinks: true,
    });
    assert.equal(enabled, true);
    assert.equal(disabled, false);
});

test("基线：全局开启但文档无反链时不显示", () => {
    const result = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: false,
    });
    assert.equal(result, false);
});

test("块属性 \"1\" 强制显示（含全局关闭 / 无反链场景）", () => {
    const globalOff = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: false,
        hasBacklinks: true,
        attributeOverride: "1",
    });
    const noBacklinks = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: false,
        attributeOverride: "1",
    });
    assert.equal(globalOff, true);
    assert.equal(noBacklinks, true);
});

test("块属性 \"-1\" 强制隐藏（含全局开启 / 有反链场景）", () => {
    const result = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
        attributeOverride: "-1",
    });
    assert.equal(result, false);
});

test("块属性为空或缺失时继承基线", () => {
    const inheritEmpty = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
        attributeOverride: "",
    });
    const inheritMissing = resolveBacklinkBottomPanelDisplay({
        isLayoutCenter: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
    });
    assert.equal(inheritEmpty, true);
    assert.equal(inheritMissing, true);
});

test("搜索预览与悬浮窗宿主合法", () => {
    const searchDialog = resolveBacklinkBottomPanelDisplay({
        isSearchDialog: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
    });
    const popover = resolveBacklinkBottomPanelDisplay({
        isPopoverBlock: true,
        globalDocumentBottomDisplay: true,
        hasBacklinks: true,
    });
    assert.equal(searchDialog, true);
    assert.equal(popover, true);
});
