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
    resolveActiveLandingTarget,
    resolveCardSourceBlock,
} from "./backlink-cursor-tracker.js";
import {
    checkHeadingCascade,
    executeSliceIngest,
    executeMoveIngest,
} from "../../service/backlink/backlink-ingest-service.ts";
import { timeCapsuleUndoManager } from "../../service/backlink/time-capsule-undo-manager.ts";
import { CacheManager } from "../../config/CacheManager.ts";
import { getChildBlocks } from "../../utils/api.ts";
import { logError } from "../../utils/logger.ts";

/**
 * 核心素材吸收动作处理
 */
export async function performMaterialIngest({
    documentGroup,
    documentLiElement,
    eventTarget = null,
    state,
    i18n = {},
    windowRef = globalThis.window,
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
    const fallbackBlockId =
        activeBacklink?.backlinkBlock?.id ||
        documentLiElement?.getAttribute?.("data-backlink-block-id") ||
        sourceRootId;

    const cardElement =
        documentLiElement?.closest?.(".backlink-card") ||
        documentLiElement?.nextElementSibling ||
        documentLiElement;

    // 解析当前卡片内用户光标所在块、选区文本或触发目标
    const selection = windowRef?.getSelection?.();
    const sourceResolution = resolveCardSourceBlock({
        cardElement,
        selection,
        eventTarget,
        fallbackBlockId,
    });

    const sourceBlockId = sourceResolution.sourceBlockId || fallbackBlockId;
    const isSlice = sourceResolution.isSlice;
    const selectedText = sourceResolution.selectedText;
    const sourceBlockElement = sourceResolution.sourceBlockElement;

    if (!sourceBlockId) {
        showMsg("未定位到待吸收的来源反链块");
        return { success: false, reason: "NO_SOURCE_BLOCK" };
    }

    // 1. 判定落点目标 (Target Landing Document & Block)
    // 目标文档必定是当前正在编辑/写作的主文档（state.rootId 优先）
    const landingTarget = resolveActiveLandingTarget({
        windowRef,
        defaultRootId: state?.rootId || "",
    });

    const targetRootId = landingTarget?.rootId || state?.rootId || "";

    if (!targetRootId) {
        showMsg(i18n?.noActiveTargetDocTip || "请先在工作区打开目标写作文档");
        return { success: false, reason: "NO_TARGET_DOC" };
    }

    let targetPreviousId = "";
    let targetParentId = "";

    // 只有当 landingTarget.blockId 确实存在且属于当前目标文档、且不等于反链源块自身时，才作为插入基准
    if (landingTarget?.blockId && landingTarget.blockId !== sourceBlockId) {
        targetPreviousId = landingTarget.blockId;
    }

    // 若当前主文档未捕获到具体光标块，寻找当前主文档的末尾块作为 previousID（确保新内容追加在正文末尾）
    if (!targetPreviousId) {
        const getChildBlocksFn = apiOverrides.getChildBlocks || getChildBlocks;
        try {
            const childBlocks = await getChildBlocksFn(targetRootId);
            if (Array.isArray(childBlocks) && childBlocks.length > 0) {
                targetPreviousId = childBlocks[childBlocks.length - 1].id;
            }
        } catch (e) {
            logError("获取目标文档末尾块失败:", e);
        }
    }

    // 若目标文档完全为空（无任何子块），则以目标文档本身为 parentID 作为首块插入
    if (!targetPreviousId) {
        targetParentId = targetRootId;
    }

    // 2. 选区切片模式处理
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

        // 若原块已被全选抽空删除，执行增量淡出动画
        if (res.wasDeleted) {
            const removeTargetElement = sourceBlockElement || cardElement;
            if (removeTargetElement?.classList?.add) {
                removeTargetElement.classList.add("backlink-item-fadeout");
                setTimeout(() => {
                    if (typeof removeTargetElement.remove === "function") {
                        removeTargetElement.remove();
                    } else if (removeTargetElement.style) {
                        removeTargetElement.style.display = "none";
                    }
                    if (cardElement && cardElement !== removeTargetElement) {
                        const remainingBlock = cardElement.querySelector?.(".backlink-document-editor [data-node-id]");
                        if (!remainingBlock && cardElement.classList?.add) {
                            cardElement.classList.add("backlink-item-fadeout");
                            setTimeout(() => {
                                if (typeof cardElement.remove === "function") {
                                    cardElement.remove();
                                } else if (cardElement.style) {
                                    cardElement.style.display = "none";
                                }
                            }, 200);
                        }
                    }
                }, 300);
            }
        }

        return { success: true, mode: "slice", newBlockId: res.newBlockId };
    }

    // 3. 整块物理搬移模式处理
    // 探测标题级联子块
    const cascadeCheck = await checkHeadingCascade(
        sourceBlockId,
        apiOverrides.getHeadingChildrenIDs
    );

    if (cascadeCheck.hasChildren) {
        if (onShowCascadeDialog) {
            const headingTitle =
                sourceBlockElement?.textContent?.trim?.() ||
                activeBacklink?.backlinkBlock?.content ||
                "";
            // 通过回调激活模态弹窗二次确认
            onShowCascadeDialog({
                sourceBlockId,
                headingTitle,
                childrenCount: cascadeCheck.count,
                onConfirmCascade: async () => {
                    await doMoveBlock();
                },
                onExtractTitleOnly: async () => {
                    // 降级为仅抽取标题文字
                    const titleText =
                        sourceBlockElement?.textContent?.trim?.() ||
                        activeBacklink?.backlinkBlock?.content ||
                        "";
                    const sliceRes = await executeSliceIngest({
                        sourceBlockId,
                        selectedText: titleText,
                        targetPreviousId: targetPreviousId || undefined,
                        targetParentId: targetParentId || undefined,
                        apiOverrides,
                    });
                    if (!sliceRes.success) {
                        showMsg(sliceRes.errorMessage || "提取标题失败");
                        return;
                    }
                    const undoRecord = {
                        id: `undo_slice_${Date.now()}`,
                        type: "slice",
                        timestamp: Date.now(),
                        sourceRootId,
                        targetRootId,
                        blockId: sliceRes.newBlockId || "",
                        originalData: {
                            srcBlockId: sourceBlockId,
                            originalKramdown: sliceRes.originalKramdown || "",
                            insertedBlockId: sliceRes.newBlockId || "",
                            wasDeleted: Boolean(sliceRes.wasDeleted),
                            srcPreviousId: "",
                            srcParentId: sourceRootId,
                        },
                    };
                    timeCapsuleUndoManager.pushUndoRecord(undoRecord);
                    CacheManager.ins.invalidateDocumentBacklinkCaches(sourceRootId);
                    CacheManager.ins.invalidateDocumentBacklinkCaches(targetRootId);
                    const tipMsg = i18n?.sliceSuccessTip || "已成功提取选中片段至正文";
                    showMsg(tipMsg);
                    onShowSnackbar?.(tipMsg, undoRecord);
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

        // 卡片或局部块增量淡出动画
        const removeTargetElement = sourceBlockElement || cardElement;
        if (removeTargetElement?.classList?.add) {
            removeTargetElement.classList.add("backlink-item-fadeout");
            setTimeout(() => {
                if (typeof removeTargetElement.remove === "function") {
                    removeTargetElement.remove();
                } else if (removeTargetElement.style) {
                    removeTargetElement.style.display = "none";
                }
                if (cardElement && cardElement !== removeTargetElement) {
                    const remainingBlock = cardElement.querySelector?.(".backlink-document-editor [data-node-id]");
                    if (!remainingBlock && cardElement.classList?.add) {
                        cardElement.classList.add("backlink-item-fadeout");
                        setTimeout(() => {
                            if (typeof cardElement.remove === "function") {
                                cardElement.remove();
                            } else if (cardElement.style) {
                                cardElement.style.display = "none";
                            }
                        }, 200);
                    }
                }
            }, 300);
        }

        return { success: true, mode: "move", blockId: sourceBlockId };
    }

    return await doMoveBlock();
}
