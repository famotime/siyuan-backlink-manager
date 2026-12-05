/**
 * 反链素材吸收与物理块重构核心服务 (Backlink Ingest Service)
 *
 * 核心职责：
 * 1. 划词选区与 Kramdown 语法边界对齐（Snap-to-boundary），保持粗体/删除线/双链等标记闭合；
 * 2. 扣除切片差分计算，保留原块尾部 IAL 属性；
 * 3. 抽空判定：若切片抽取后原块无正文，标记为全选抽空（可降级为物理删除原块）；
 * 4. 标题级联子块检测与阻断二次确认准备；
 * 5. 加密笔记本单向明文外溢拦截与只读笔记本安全门控；
 * 6. 执行切片吸收与整块移动事务调度。
 */

import {
    moveBlock,
    updateBlock,
    insertBlock,
    deleteBlock,
    getHeadingChildrenIDs,
    getBlockKramdown,
    getNotebookConf,
} from "../../utils/api.ts";
import { logError } from "../../utils/logger.ts";

export interface SliceDiffResult {
    updatedKramdown: string;
    extractedText: string;
    isEmptyAfterExtraction: boolean;
}

export interface SecurityGuardResult {
    allowed: boolean;
    reason?: "read_only" | "crypto_barrier";
    message?: string;
}

export interface HeadingCascadeCheckResult {
    hasChildren: boolean;
    count: number;
    childIds: string[];
}

export interface IngestExecutionResult {
    success: boolean;
    mode: "slice" | "move";
    sourceBlockId: string;
    targetBlockId?: string;
    newBlockId?: string;
    wasDeleted?: boolean;
    originalKramdown?: string;
    errorMessage?: string;
}

/**
 * 清理残留的无效空 Markdown 标记对（如 ****, ~~~~, ``, ====）
 */
function cleanupEmptyMarkdownWrappers(text: string): string {
    return text
        .replace(/\*\*\s*\*\*/g, "")
        .replace(/~~\s*~~/g, "")
        .replace(/==\s*==/g, "")
        .replace(/`\s*`/g, "")
        .replace(/\(\(\s*\)\)/g, "");
}

/**
 * 边界对齐：如果选中的纯文本两侧恰好是成对的 Markdown 标记，将其一同提取并闭合
 */
function alignMarkdownSyntaxBoundary(
    bodyContent: string,
    cleanSelected: string
): { index: number; matchLength: number; extractedText: string } {
    let index = bodyContent.indexOf(cleanSelected);
    if (index === -1) {
        return { index: -1, matchLength: 0, extractedText: cleanSelected };
    }

    let matchLength = cleanSelected.length;
    let extractedText = cleanSelected;

    // 检查成对标记：粗体 **、删除线 ~~、高亮 ==、行内代码 `
    const wrappers = ["**", "~~", "==", "`", "*", "_"];
    for (const w of wrappers) {
        const wLen = w.length;
        if (
            index >= wLen &&
            bodyContent.slice(index - wLen, index) === w &&
            bodyContent.slice(index + matchLength, index + matchLength + wLen) === w
        ) {
            index = index - wLen;
            matchLength = matchLength + wLen * 2;
            extractedText = `${w}${cleanSelected}${w}`;
            break;
        }
    }

    // 检查双链引用标记: ((id "cleanSelected"))
    const refPrefix = bodyContent.lastIndexOf("((", index);
    if (refPrefix !== -1 && refPrefix >= index - 40) {
        const refSuffix = bodyContent.indexOf("))", index + matchLength);
        if (refSuffix !== -1 && refSuffix <= index + matchLength + 5) {
            const potentialRef = bodyContent.slice(refPrefix, refSuffix + 2);
            if (potentialRef.includes(cleanSelected)) {
                matchLength = refSuffix + 2 - refPrefix;
                index = refPrefix;
                extractedText = potentialRef;
            }
        }
    }

    return { index, matchLength, extractedText };
}

/**
 * 计算选区差分切片，保护 Kramdown 闭合标记与尾部 IAL 属性
 */
export function calculateSliceDiffWithIAL(
    originalKramdown: string,
    selectedText: string
): SliceDiffResult {
    const cleanSelected = String(selectedText || "").trim();
    if (!cleanSelected || !originalKramdown) {
        return {
            updatedKramdown: originalKramdown || "",
            extractedText: cleanSelected,
            isEmptyAfterExtraction: false,
        };
    }

    // 分离正文与尾部 IAL ({: id="..." ...})
    const ialMatch = originalKramdown.match(/(\s*\{:[^}]+\}\s*)$/);
    const ialString = ialMatch ? ialMatch[1] : "";
    const bodyContent = ialMatch ? originalKramdown.slice(0, ialMatch.index) : originalKramdown;

    // 边界对齐识别
    const { index, matchLength, extractedText } = alignMarkdownSyntaxBoundary(bodyContent, cleanSelected);

    if (index === -1) {
        // 直接匹配未命中，降级返回
        return {
            updatedKramdown: originalKramdown,
            extractedText: cleanSelected,
            isEmptyAfterExtraction: false,
        };
    }

    const before = bodyContent.slice(0, index);
    const after = bodyContent.slice(index + matchLength);
    let remainingBody = cleanupEmptyMarkdownWrappers(before + after).replace(/\n\s*\n/g, "\n").trim();

    // 判定抽空状态
    if (!remainingBody) {
        return {
            updatedKramdown: "",
            extractedText,
            isEmptyAfterExtraction: true,
        };
    }

    const ialSuffix = ialString
        ? (ialString.startsWith("\n") ? ialString : `\n${ialString.trim()}`)
        : "";
    return {
        updatedKramdown: remainingBody + ialSuffix,
        extractedText,
        isEmptyAfterExtraction: false,
    };
}

/**
 * 笔记本边界与加密状态检测
 */
export function checkIngestSecurityGuards(
    sourceConfData: any,
    targetConfData: any
): SecurityGuardResult {
    const sourceConf = sourceConfData?.conf || sourceConfData;
    const targetConf = targetConfData?.conf || targetConfData;

    // 1. 只读笔记本拦截
    if (sourceConf?.closed) {
        return {
            allowed: false,
            reason: "read_only",
            message: "源笔记本处于只读或关闭状态，禁止抽取或移动内容",
        };
    }

    // 2. 密码盒加密单向门控：禁止从加密笔记本向未加密普通笔记本迁移
    const isSourceEncrypted = Boolean(sourceConf?.encrypted);
    const isTargetEncrypted = Boolean(targetConf?.encrypted);

    if (isSourceEncrypted && !isTargetEncrypted) {
        return {
            allowed: false,
            reason: "crypto_barrier",
            message: "出于安全防护，禁止从加密密码盒单向迁移内容至明文笔记本",
        };
    }

    return { allowed: true };
}

/**
 * 校验两个笔记本之间的迁移安全门控
 */
export async function verifyNotebookIngestGuards(
    sourceNotebookId: string,
    targetNotebookId: string,
    getNotebookConfFn: typeof getNotebookConf = getNotebookConf
): Promise<SecurityGuardResult> {
    if (!sourceNotebookId || !targetNotebookId) {
        return { allowed: true };
    }
    try {
        const [sourceConf, targetConf] = await Promise.all([
            getNotebookConfFn(sourceNotebookId),
            getNotebookConfFn(targetNotebookId),
        ]);
        return checkIngestSecurityGuards(sourceConf, targetConf);
    } catch (err) {
        logError("获取笔记本配置校验失败:", err);
        return { allowed: true };
    }
}

/**
 * 标题级联子块检测
 */
export async function checkHeadingCascade(
    headingBlockId: string,
    getChildrenIDsFn: (id: string) => Promise<string[]> = getHeadingChildrenIDs
): Promise<HeadingCascadeCheckResult> {
    if (!headingBlockId) {
        return { hasChildren: false, count: 0, childIds: [] };
    }
    try {
        const children = await getChildrenIDsFn(headingBlockId);
        const childIds = Array.isArray(children) ? children : [];
        return {
            hasChildren: childIds.length > 0,
            count: childIds.length,
            childIds,
        };
    } catch (error) {
        logError("探测标题下辖子块失败:", error);
        return { hasChildren: false, count: 0, childIds: [] };
    }
}

/**
 * 执行切片抽取事务
 */
export async function executeSliceIngest({
    sourceBlockId,
    selectedText,
    targetPreviousId,
    targetParentId,
    originalKramdown: preloadedKramdown,
    apiOverrides = {},
}: {
    sourceBlockId: string;
    selectedText: string;
    targetPreviousId?: string;
    targetParentId?: string;
    originalKramdown?: string;
    apiOverrides?: {
        getBlockKramdown?: typeof getBlockKramdown;
        insertBlock?: typeof insertBlock;
        updateBlock?: typeof updateBlock;
        deleteBlock?: typeof deleteBlock;
    };
}): Promise<IngestExecutionResult> {
    const getKramdownFn = apiOverrides.getBlockKramdown || getBlockKramdown;
    const insertBlockFn = apiOverrides.insertBlock || insertBlock;
    const updateBlockFn = apiOverrides.updateBlock || updateBlock;
    const deleteBlockFn = apiOverrides.deleteBlock || deleteBlock;

    try {
        let originalKramdown = preloadedKramdown;
        if (!originalKramdown) {
            const res = await getKramdownFn(sourceBlockId);
            originalKramdown = res?.kramdown || "";
        }

        if (!originalKramdown) {
            return {
                success: false,
                mode: "slice",
                sourceBlockId,
                errorMessage: "获取源块 Kramdown 内容为空",
            };
        }

        const diffResult = calculateSliceDiffWithIAL(originalKramdown, selectedText);
        if (!diffResult.extractedText) {
            return {
                success: false,
                mode: "slice",
                sourceBlockId,
                errorMessage: "未检测到有效的提取片段文本",
            };
        }

        // 1. 在目标位置插入新块
        const insertRes = await insertBlockFn(
            "markdown",
            diffResult.extractedText,
            targetPreviousId,
            targetParentId
        );

        if (!insertRes || !insertRes.newBlockId) {
            return {
                success: false,
                mode: "slice",
                sourceBlockId,
                errorMessage: "在目标文档插入新块失败",
            };
        }

        const newBlockId = insertRes.newBlockId;

        // 2. 更新或删除源块
        let wasDeleted = false;
        if (diffResult.isEmptyAfterExtraction) {
            const delOk = await deleteBlockFn(sourceBlockId);
            if (!delOk) {
                logError(`切片全选抽空后删除源块失败: ${sourceBlockId}`);
                return {
                    success: false,
                    mode: "slice",
                    sourceBlockId,
                    newBlockId,
                    errorMessage: "目标块已插入，但删除原块失败",
                };
            }
            wasDeleted = true;
        } else {
            const updateOk = await updateBlockFn("markdown", diffResult.updatedKramdown, sourceBlockId);
            if (!updateOk) {
                logError(`切片后更新源块失败: ${sourceBlockId}`);
                return {
                    success: false,
                    mode: "slice",
                    sourceBlockId,
                    newBlockId,
                    errorMessage: "目标块已插入，但更新原块失败",
                };
            }
        }

        return {
            success: true,
            mode: "slice",
            sourceBlockId,
            targetBlockId: targetPreviousId || targetParentId,
            newBlockId,
            wasDeleted,
            originalKramdown,
        };
    } catch (err: any) {
        logError("executeSliceIngest 异常:", err);
        return {
            success: false,
            mode: "slice",
            sourceBlockId,
            errorMessage: err?.message || String(err),
        };
    }
}

/**
 * 执行整块物理移动事务
 */
export async function executeMoveIngest({
    sourceBlockId,
    targetPreviousId,
    targetParentId,
    apiOverrides = {},
}: {
    sourceBlockId: string;
    targetPreviousId?: string;
    targetParentId?: string;
    apiOverrides?: {
        moveBlock?: typeof moveBlock;
    };
}): Promise<IngestExecutionResult> {
    const moveBlockFn = apiOverrides.moveBlock || moveBlock;
    try {
        const ok = await moveBlockFn(sourceBlockId, targetPreviousId, targetParentId);
        if (!ok) {
            return {
                success: false,
                mode: "move",
                sourceBlockId,
                errorMessage: "内核 moveBlock 移动失败",
            };
        }

        return {
            success: true,
            mode: "move",
            sourceBlockId,
            targetBlockId: targetPreviousId || targetParentId,
            newBlockId: sourceBlockId,
        };
    } catch (err: any) {
        logError("executeMoveIngest 异常:", err);
        return {
            success: false,
            mode: "move",
            sourceBlockId,
            errorMessage: err?.message || String(err),
        };
    }
}
