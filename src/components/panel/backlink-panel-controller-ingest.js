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
    verifyNotebookIngestGuards,
} from "../../service/backlink/backlink-ingest-service.ts";
import { timeCapsuleUndoManager } from "../../service/backlink/time-capsule-undo-manager.ts";
import { CacheManager } from "../../config/CacheManager.ts";
import {
    getBlockAttrs,
    getChildBlocks,
    getNotebookConf,
    sql,
} from "../../utils/api.ts";
import { logError } from "../../utils/logger.ts";

function escapeSqlLiteral(value = "") {
    return String(value ?? "").replace(/'/g, "''");
}

/**
 * 依据用户选定的落点模式与目标文档子块列表，计算最终插入锚点（previousID / parentID）
 * 遵循思源内核 insertBlock / moveBlock 约定：previousID 省略且传入 parentID 时插入父块开头
 * @param {any} [options]
 */
export function resolveTargetInsertionAnchor({
    position = "docEnd",
    targetRootId = "",
    childBlocks = [],
    activeHeadingBlockId = "",
} = {}) {
    const blocks = Array.isArray(childBlocks) ? childBlocks : [];
    if (position === "docStart" || blocks.length === 0) {
        return {
            targetPreviousId: "",
            targetParentId: targetRootId,
        };
    }

    if (position === "activeSectionEnd") {
        // 优先使用外部定位的活跃标题；否则回溯目标文档中的最后一个标题块
        let headingIndex = -1;
        if (activeHeadingBlockId) {
            headingIndex = blocks.findIndex((b) => b?.id === activeHeadingBlockId);
        }
        if (headingIndex < 0) {
            for (let i = blocks.length - 1; i >= 0; i--) {
                if (blocks[i]?.type === "h") {
                    headingIndex = i;
                    break;
                }
            }
        }
        if (headingIndex >= 0) {
            const headingSubType = String(blocks[headingIndex]?.subType || "");
            const headingLevel = Number(headingSubType.replace(/^h/i, "")) || 6;
            let sectionEndIndex = headingIndex;
            for (let i = headingIndex + 1; i < blocks.length; i++) {
                if (blocks[i]?.type === "h") {
                    const nextLevel =
                        Number(String(blocks[i]?.subType || "").replace(/^h/i, "")) || 6;
                    if (nextLevel <= headingLevel) {
                        break;
                    }
                }
                sectionEndIndex = i;
            }
            const anchorId = blocks[sectionEndIndex]?.id || "";
            if (anchorId) {
                return { targetPreviousId: anchorId, targetParentId: "" };
            }
        }
    }

    const tailId = blocks[blocks.length - 1]?.id || "";
    if (tailId) {
        return { targetPreviousId: tailId, targetParentId: "" };
    }
    return { targetPreviousId: "", targetParentId: targetRootId };
}

/**
 * 从 Protyle 实例 DOM 中尝试定位最后一个标题块 ID（作为活动章节参照）
 */
function findLastHeadingBlockIdFromProtyle(protyle) {
    const wysiwyg = protyle?.wysiwyg?.element;
    const headingEls = wysiwyg?.querySelectorAll?.('[data-type="NodeHeading"][data-node-id]');
    if (!headingEls || headingEls.length === 0) {
        return "";
    }
    return headingEls[headingEls.length - 1]?.getAttribute?.("data-node-id") || "";
}

/**
 * 批量读取源块与目标文档元数据（所属笔记本 box、源块 parent_id 等）
 * @param {any} [options]
 */
async function fetchIngestBlockMetadata({
    sourceBlockId,
    targetRootId,
    sqlFn = sql,
} = {}) {
    const ids = Array.from(new Set([sourceBlockId, targetRootId].filter(Boolean)));
    if (ids.length === 0 || typeof sqlFn !== "function") {
        return { sourceBlockRow: null, targetDocRow: null };
    }
    try {
        const idListSql = ids.map((id) => `'${escapeSqlLiteral(id)}'`).join(", ");
        const rows = await sqlFn(
            `SELECT id, box, parent_id, root_id, updated FROM blocks WHERE id IN (${idListSql})`,
        );
        if (!Array.isArray(rows)) {
            return { sourceBlockRow: null, targetDocRow: null };
        }
        return {
            sourceBlockRow: rows.find((row) => row?.id === sourceBlockId) || null,
            targetDocRow: rows.find((row) => row?.id === targetRootId) || null,
        };
    } catch (error) {
        logError("查询写入块元数据失败:", error);
        return { sourceBlockRow: null, targetDocRow: null };
    }
}

/**
 * 捕获源块在移动或抽空前的位置快照（父块 ID 与直接前序兄弟块 ID）
 * @param {any} [options]
 */
async function captureSourcePositionSnapshot({
    sourceBlockId,
    fallbackParentId,
    getChildBlocksFn = getChildBlocks,
} = {}) {
    const srcParentId = fallbackParentId || "";
    let srcPreviousId = "";
    if (!srcParentId || typeof getChildBlocksFn !== "function") {
        return { srcParentId, srcPreviousId };
    }
    try {
        const siblings = await getChildBlocksFn(srcParentId);
        if (Array.isArray(siblings)) {
            const idx = siblings.findIndex((item) => item?.id === sourceBlockId);
            if (idx > 0) {
                srcPreviousId = siblings[idx - 1]?.id || "";
            }
        }
    } catch (error) {
        logError("捕获源块前序位置失败:", error);
    }
    return { srcParentId, srcPreviousId };
}

/**
 * 读取目标块的最新 updated 时间戳，供 TimeCapsuleUndoManager 脏数据检查使用
 */
async function captureTargetUpdatedTimestamp(
    blockId,
    getBlockAttrsFn = getBlockAttrs,
) {
    if (!blockId || typeof getBlockAttrsFn !== "function") {
        return "";
    }
    try {
        const attrs = await getBlockAttrsFn(blockId);
        return attrs?.updated || "";
    } catch (error) {
        logError("读取目标块时间戳失败:", error);
        return "";
    }
}

/**
 * 核心素材吸收动作处理
 * @param {any} [options]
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
    onSelectLandingPosition = null,
    showMessageFn = null,
    apiOverrides = {},
} = {}) {
    const showMsg = showMessageFn || windowRef?.siyuan?.showMessage || (() => {});
    if (!documentGroup) {
        showMsg(i18n?.ingestInvalidGroupTip || "无效的来源文档数据");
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
        showMsg(i18n?.ingestNoSourceBlockTip || "未定位到待吸收的来源反链块");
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

    const sqlFn = apiOverrides.sql || sql;
    const getChildBlocksFn = apiOverrides.getChildBlocks || getChildBlocks;
    const getNotebookConfFn = apiOverrides.getNotebookConf || getNotebookConf;
    const getBlockAttrsFn = apiOverrides.getBlockAttrs || getBlockAttrs;

    // 1.5 查询源块与目标文档元数据：执行跨笔记本安全门控 + 准备源位置快照
    const { sourceBlockRow, targetDocRow } = await fetchIngestBlockMetadata({
        sourceBlockId,
        targetRootId,
        sqlFn,
    });
    const sourceNotebookId =
        sourceBlockRow?.box ||
        (sourceBlockId === activeBacklink?.backlinkBlock?.id ? activeBacklink?.backlinkBlock?.box : "") ||
        documentGroup?.documentBlock?.box ||
        "";
    const targetNotebookId =
        targetDocRow?.box ||
        landingTarget?.protyle?.block?.box ||
        "";

    const securityGuardRes = await verifyNotebookIngestGuards(
        sourceNotebookId,
        targetNotebookId,
        getNotebookConfFn,
    );
    if (!securityGuardRes.allowed) {
        const blockedMsg =
            securityGuardRes.reason === "crypto_barrier"
                ? i18n?.ingestCryptoBarrierBlocked || securityGuardRes.message
                : i18n?.ingestReadOnlyBlocked || securityGuardRes.message;
        showMsg(blockedMsg || "当前笔记本安全策略禁止迁移此内容");
        return {
            success: false,
            reason:
                securityGuardRes.reason === "crypto_barrier"
                    ? "CRYPTO_BARRIER"
                    : "READ_ONLY",
            error: blockedMsg,
        };
    }

    const fallbackParentId =
        sourceBlockRow?.parent_id ||
        (sourceBlockId === activeBacklink?.backlinkBlock?.id
            ? activeBacklink?.backlinkBlock?.parent_id
            : "") ||
        sourceRootId;
    const sourcePositionSnapshot = await captureSourcePositionSnapshot({
        sourceBlockId,
        fallbackParentId,
        getChildBlocksFn,
    });

    let targetPreviousId = "";
    let targetParentId = "";

    // 只有当 landingTarget.blockId 确实存在且属于当前目标文档、且不等于反链源块自身时，才作为插入基准
    if (landingTarget?.blockId && landingTarget.blockId !== sourceBlockId) {
        targetPreviousId = landingTarget.blockId;
    }

    // 若当前主文档未捕获到具体光标块：
    // - 接入了落点选择器回调时弹出位置选择器，由用户选择 docEnd / activeSectionEnd / docStart；
    // - 未提供回调（如单元测试或无 UI 调用）时默认退化为追加到目标文档末尾
    if (!targetPreviousId) {
        let selectedPosition = "docEnd";
        if (typeof onSelectLandingPosition === "function") {
            const picked = await onSelectLandingPosition({
                targetRootId,
                targetDocTitle:
                    landingTarget?.targetTitle ||
                    targetDocRow?.content ||
                    "",
            });
            if (!picked) {
                return { success: false, reason: "CANCELLED_BY_USER" };
            }
            selectedPosition = picked;
        }

        let childBlocks = [];
        if (selectedPosition !== "docStart") {
            try {
                const fetched = await getChildBlocksFn(targetRootId);
                childBlocks = Array.isArray(fetched) ? fetched : [];
            } catch (e) {
                logError("获取目标文档子块失败:", e);
            }
        }

        const anchor = resolveTargetInsertionAnchor({
            position: selectedPosition,
            targetRootId,
            childBlocks,
            activeHeadingBlockId: findLastHeadingBlockIdFromProtyle(landingTarget?.protyle),
        });
        targetPreviousId = anchor.targetPreviousId;
        targetParentId = anchor.targetParentId;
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
            showMsg(res.errorMessage || i18n?.ingestSliceFailedTip || "提取片段失败");
            return { success: false, reason: "SLICE_FAILED", error: res.errorMessage };
        }

        const targetBlockInitialUpdated = await captureTargetUpdatedTimestamp(
            res.newBlockId || "",
            getBlockAttrsFn,
        );

        // 压入撤销栈
        const undoRecord = {
            id: `undo_slice_${Date.now()}`,
            type: /** @type {"slice"} */ ("slice"),
            timestamp: Date.now(),
            sourceRootId,
            targetRootId,
            blockId: res.newBlockId || "",
            ...(targetBlockInitialUpdated ? { targetBlockInitialUpdated } : {}),
            originalData: {
                srcBlockId: sourceBlockId,
                originalKramdown: res.originalKramdown || "",
                insertedBlockId: res.newBlockId || "",
                wasDeleted: Boolean(res.wasDeleted),
                srcPreviousId: sourcePositionSnapshot.srcPreviousId,
                srcParentId: sourcePositionSnapshot.srcParentId,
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
                        showMsg(sliceRes.errorMessage || i18n?.ingestExtractTitleFailedTip || "提取标题失败");
                        return;
                    }
                    const targetBlockInitialUpdated = await captureTargetUpdatedTimestamp(
                        sliceRes.newBlockId || "",
                        getBlockAttrsFn,
                    );
                    const undoRecord = {
                        id: `undo_slice_${Date.now()}`,
                        type: /** @type {"slice"} */ ("slice"),
                        timestamp: Date.now(),
                        sourceRootId,
                        targetRootId,
                        blockId: sliceRes.newBlockId || "",
                        ...(targetBlockInitialUpdated ? { targetBlockInitialUpdated } : {}),
                        originalData: {
                            srcBlockId: sourceBlockId,
                            originalKramdown: sliceRes.originalKramdown || "",
                            insertedBlockId: sliceRes.newBlockId || "",
                            wasDeleted: Boolean(sliceRes.wasDeleted),
                            srcPreviousId: sourcePositionSnapshot.srcPreviousId,
                            srcParentId: sourcePositionSnapshot.srcParentId,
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
            showMsg(moveRes.errorMessage || i18n?.ingestMoveFailedTip || "整块移动失败");
            return { success: false, reason: "MOVE_FAILED", error: moveRes.errorMessage };
        }

        const targetBlockInitialUpdated = await captureTargetUpdatedTimestamp(
            sourceBlockId,
            getBlockAttrsFn,
        );

        const undoRecord = {
            id: `undo_move_${Date.now()}`,
            type: /** @type {"move"} */ ("move"),
            timestamp: Date.now(),
            sourceRootId,
            targetRootId,
            blockId: sourceBlockId,
            ...(targetBlockInitialUpdated ? { targetBlockInitialUpdated } : {}),
            moveData: {
                srcPreviousId: sourcePositionSnapshot.srcPreviousId,
                srcParentId: sourcePositionSnapshot.srcParentId,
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
