/**
 * 反链素材吸收与物理重构控制器交互子域 (Backlink Ingest Controller)
 * 职责：
 * 1. 代理素材迁移点击与快捷键（Ctrl+Enter）事件；
 * 2. 判定选区切片模式 vs 整块搬移模式；
 * 3. 校验权限门控（跨加密笔记本边界、源笔记本只读）；
 * 4. 标题级联子块检测与阻断二次确认；
 * 5. 调用 Ingest Service 执行事务，入栈 Time Capsule 撤销记录并触发通知 Snackbar。
 */

import {
    isSelectionInsideCard,
    getSelectedTextInCard,
    escapeContainerToTopBlockId,
    resolveActiveLandingTarget,
    getLastActiveCursor,
} from "./backlink-cursor-tracker.js";
import {
    checkHeadingCascade,
    checkIngestSecurityGuards,
    executeSliceIngest,
    executeMoveIngest,
} from "../../service/backlink/backlink-ingest-service.ts";
import { timeCapsuleUndoManager } from "../../service/backlink/time-capsule-undo-manager.ts";
import { CacheManager } from "../../config/CacheManager.ts";
import { logError, logInfo } from "../../utils/logger.ts";

/**
 * 核心素材吸收动作处理
 */
export async function performMaterialIngest({
    documentGroup,
    documentLiElement,
    state,
    i18n = {},
    windowRef = globalThis.window,
    documentRef = globalThis.document,
    onShowSnackbar = null,
    onShowCascadeDialog = null,
    showMessageFn = null,
    apiOverrides = {},
} = {}) {
    const showMsg = showMessageFn || windowRef?.siyuan?.showMessage || (() => {});
    if (!documentGroup) {
        showMsg("无效的来源文档数据");
        return { success: false, reason: "INVALID_GROUP" };
    }

    const sourceRootId = documentGroup.documentId;
    const activeBacklink = documentGroup.activeBacklink;
    const sourceBlockId =
        activeBacklink?.backlinkBlock?.id ||
        documentLiElement?.getAttribute?.("data-backlink-block-id") ||
        sourceRootId;

    if (!sourceBlockId) {
        showMsg("未定位到待吸收的来源反链块");
        return { success: false, reason: "NO_SOURCE_BLOCK" };
    }

    // 1. 判定落点目标 (Target Landing Document & Block)
    const landingTarget = resolveActiveLandingTarget({
        documentRef,
        windowRef,
        defaultRootId: state?.rootId || "",
    });

    if (!landingTarget || !landingTarget.rootId) {
        showMsg(i18n?.noActiveTargetDocTip || "请先在工作区打开目标写作文档");
        return { success: false, reason: "NO_TARGET_DOC" };
    }

    const targetRootId = landingTarget.rootId;
    let targetPreviousId = landingTarget.blockId || "";
    let targetParentId = "";

    // 尝试根据活动光标元素进行破坏性容器外逃逸
    if (landingTarget.protyle?.wysiwyg?.element) {
        const selection = windowRef?.getSelection?.();
        const anchorNode = selection?.anchorNode;
        if (anchorNode) {
            const anchorEl = anchorNode.nodeType === 1 ? anchorNode : anchorNode.parentElement;
            const escapedId = escapeContainerToTopBlockId(anchorEl);
            if (escapedId) {
                targetPreviousId = escapedId;
            }
        }
    }

    // 若无明确的前序块，则插入至目标文档末尾 (parentID = targetRootId)
    if (!targetPreviousId) {
        targetParentId = targetRootId;
    }

    // 2. 检查选区状态以决策双模 (Slice vs Move)
    const selection = windowRef?.getSelection?.();
    const cardElement =
        documentLiElement?.closest?.(".backlink-card") ||
        documentLiElement?.nextElementSibling ||
        documentLiElement;

    const isSlice = isSelectionInsideCard(selection, cardElement);
    const selectedText = isSlice ? getSelectedTextInCard(selection, cardElement) : "";

    // 3. 选区切片模式处理
    if (isSlice && selectedText) {
        const res = await executeSliceIngest({
            sourceBlockId,
            selectedText,
            targetPreviousId: targetPreviousId || undefined,
            targetParentId: targetParentId || undefined,
            apiOverrides,
        });

        if (!res.success) {
            showMsg(res.errorMessage || "提取片段失败");
            return { success: false, reason: "SLICE_FAILED", error: res.errorMessage };
        }

        // 压入撤销栈
        const undoRecord = {
            id: `undo_slice_${Date.now()}`,
            type: "slice",
            timestamp: Date.now(),
            sourceRootId,
            targetRootId,
            blockId: res.newBlockId || "",
            originalData: {
                srcBlockId: sourceBlockId,
                originalKramdown: res.originalKramdown || "",
                insertedBlockId: res.newBlockId || "",
                wasDeleted: Boolean(res.wasDeleted),
                srcPreviousId: "",
                srcParentId: sourceRootId,
            },
        };
        timeCapsuleUndoManager.pushUndoRecord(undoRecord);

        // 刷新缓存与通知
        CacheManager.ins.invalidateDocumentBacklinkCaches(sourceRootId);
        CacheManager.ins.invalidateDocumentBacklinkCaches(targetRootId);

        const tipMsg = i18n?.sliceSuccessTip || "已成功提取选中片段至正文";
        showMsg(tipMsg);
        onShowSnackbar?.(tipMsg, undoRecord);

        return { success: true, mode: "slice", newBlockId: res.newBlockId };
    }

    // 4. 整块物理搬移模式处理
    // 探测标题级联子块
    const cascadeCheck = await checkHeadingCascade(
        sourceBlockId,
        apiOverrides.getHeadingChildrenIDs
    );

    if (cascadeCheck.hasChildren) {
        if (onShowCascadeDialog) {
            // 通过回调激活模态弹窗二次确认
            onShowCascadeDialog({
                sourceBlockId,
                childrenCount: cascadeCheck.count,
                onConfirmCascade: async () => {
                    await doMoveBlock();
                },
                onExtractTitleOnly: async () => {
                    // 降级为仅抽取标题文字
                    const titleText = activeBacklink?.backlinkBlock?.content || "";
                    await executeSliceIngest({
                        sourceBlockId,
                        selectedText: titleText,
                        targetPreviousId: targetPreviousId || undefined,
                        targetParentId: targetParentId || undefined,
                        apiOverrides,
                    });
                },
            });
            return { success: true, mode: "move_pending_dialog" };
        }
    }

    // 执行整块搬移
    async function doMoveBlock() {
        const moveRes = await executeMoveIngest({
            sourceBlockId,
            targetPreviousId: targetPreviousId || undefined,
            targetParentId: targetParentId || undefined,
            apiOverrides,
        });

        if (!moveRes.success) {
            showMsg(moveRes.errorMessage || "整块移动失败");
            return { success: false, reason: "MOVE_FAILED", error: moveRes.errorMessage };
        }

        const undoRecord = {
            id: `undo_move_${Date.now()}`,
            type: "move",
            timestamp: Date.now(),
            sourceRootId,
            targetRootId,
            blockId: sourceBlockId,
            moveData: {
                srcPreviousId: "",
                srcParentId: sourceRootId,
            },
        };
        timeCapsuleUndoManager.pushUndoRecord(undoRecord);

        CacheManager.ins.invalidateDocumentBacklinkCaches(sourceRootId);
        CacheManager.ins.invalidateDocumentBacklinkCaches(targetRootId);

        const moveTip = i18n?.moveSuccessTip || "已将整块迁移至正文";
        showMsg(moveTip);
        onShowSnackbar?.(moveTip, undoRecord);

        return { success: true, mode: "move", blockId: sourceBlockId };
    }

    return await doMoveBlock();
}
