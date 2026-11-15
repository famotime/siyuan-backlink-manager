/**
 * 时空胶囊撤销与事务回滚管理器 (Time-Capsule Undo Manager)
 *
 * 核心职责：
 * 1. 会话级 Undo 事务栈管理，记录每次切片抽取或整块搬移的快照；
 * 2. 前置脏数据检查（Dirty Check）：比对目标块最新 updated 时间戳，防止误删用户二次编辑内容；
 * 3. 逆向 API 调度：
 *    - 选区切片模式：删除目标新块 + 恢复原块 Kramdown（若抽空删除则重新 insertBlock）；
 *    - 整块搬移模式：逆向 moveBlock 归位至源父块/前序块；
 * 4. sessionStorage 凭据备份与防抖失效联动。
 */

import {
    deleteBlock,
    updateBlock,
    insertBlock,
    moveBlock,
    getBlockAttrs,
} from "../../utils/api.ts";
import { logError } from "../../utils/logger.ts";

export type UndoCacheInvalidator = (rootId: string) => void;

let globalCacheInvalidator: UndoCacheInvalidator | null = null;

/**
 * 注册全局撤销后缓存失效处理器（由 CacheManager 或控制器在初始化时注入）
 */
export function registerUndoCacheInvalidator(invalidator: UndoCacheInvalidator | null): void {
    globalCacheInvalidator = invalidator;
}

export function getUndoCacheInvalidator(): UndoCacheInvalidator | null {
    return globalCacheInvalidator;
}

export interface IngestUndoRecord {
    id: string;              // 事务唯一流水 ID
    type: "slice" | "move";  // 迁移模式
    timestamp: number;       // 触发时间戳
    sourceRootId: string;    // 来源文档 ID
    targetRootId: string;    // 目标文档 ID
    blockId: string;         // 被移动或新生成的块 ID
    targetBlockInitialUpdated?: string; // 插入时目标块的时间戳 (用于脏检查)
    originalData?: {         // 选区切片模式恢复快照
        srcBlockId: string;
        originalKramdown: string;
        insertedBlockId: string;
        wasDeleted: boolean; // 若全选抽空原块是否被物理删除
        srcPreviousId?: string;
        srcParentId?: string;
    };
    moveData?: {             // 整块移动模式恢复快照
        srcPreviousId?: string;
        srcParentId?: string;
    };
}

export interface RollbackResult {
    success: boolean;
    isDirty?: boolean;
    record?: IngestUndoRecord;
    errorMessage?: string;
}

const SESSION_STORAGE_KEY = "SY_BACKLINK_INGEST_UNDO_STACK";

export class TimeCapsuleUndoManager {
    private undoStack: IngestUndoRecord[] = [];
    private maxStackSize: number = 30;

    constructor() {
        this.restoreFromSessionStorage();
    }

    /**
     * 压入新的撤销事务凭证
     */
    public pushUndoRecord(record: IngestUndoRecord): void {
        if (!record || !record.id) return;
        this.undoStack.push(record);
        if (this.undoStack.length > this.maxStackSize) {
            this.undoStack.shift();
        }
        this.saveToSessionStorage();
    }

    /**
     * 查看栈顶撤销事务凭证
     */
    public peekUndoRecord(): IngestUndoRecord | null {
        if (this.undoStack.length === 0) return null;
        return this.undoStack[this.undoStack.length - 1];
    }

    /**
     * 弹出栈顶撤销事务凭证
     */
    public popUndoRecord(): IngestUndoRecord | null {
        const record = this.undoStack.pop() || null;
        this.saveToSessionStorage();
        return record;
    }

    /**
     * 获取全部待撤销记录
     */
    public getUndoStack(): IngestUndoRecord[] {
        return [...this.undoStack];
    }

    /**
     * 清空事务栈
     */
    public clearUndoStack(): void {
        this.undoStack = [];
        this.saveToSessionStorage();
    }

    /**
     * 检查目标块是否发生二次手动编辑（脏数据检测）
     */
    public async checkIsDirty(
        record: IngestUndoRecord,
        getUpdatedFn?: (blockId: string) => Promise<string | null>
    ): Promise<boolean> {
        if (!record.targetBlockInitialUpdated) {
            return false;
        }

        const targetBlockId =
            record.type === "slice"
                ? record.originalData?.insertedBlockId || record.blockId
                : record.blockId;

        if (!targetBlockId) return false;

        try {
            let currentUpdated: string | null = null;
            if (getUpdatedFn) {
                currentUpdated = await getUpdatedFn(targetBlockId);
            } else {
                const attrs = await getBlockAttrs(targetBlockId);
                currentUpdated = attrs?.updated || null;
            }

            if (!currentUpdated) return false;

            // 若当前更新时间戳与插入时记录的初始时间戳不同，说明已被二次修改
            return currentUpdated !== record.targetBlockInitialUpdated;
        } catch (err) {
            logError("脏数据检查异常:", err);
            return false;
        }
    }

    /**
     * 执行逆向事务回滚
     */
    public async rollback(
        record: IngestUndoRecord,
        options: {
            force?: boolean;
            getUpdatedFn?: (blockId: string) => Promise<string | null>;
            onInvalidateCache?: UndoCacheInvalidator;
            apiOverrides?: {
                deleteBlock?: typeof deleteBlock;
                updateBlock?: typeof updateBlock;
                insertBlock?: typeof insertBlock;
                moveBlock?: typeof moveBlock;
            };
        } = {}
    ): Promise<RollbackResult> {
        if (!record) {
            return { success: false, errorMessage: "撤销凭据为空" };
        }

        // 1. 脏数据检查
        if (!options.force) {
            const isDirty = await this.checkIsDirty(record, options.getUpdatedFn);
            if (isDirty) {
                return {
                    success: false,
                    isDirty: true,
                    record,
                    errorMessage: "目标块已被二次修改，强行回滚将丢失新编辑的内容",
                };
            }
        }

        const deleteBlockFn = options.apiOverrides?.deleteBlock || deleteBlock;
        const updateBlockFn = options.apiOverrides?.updateBlock || updateBlock;
        const insertBlockFn = options.apiOverrides?.insertBlock || insertBlock;
        const moveBlockFn = options.apiOverrides?.moveBlock || moveBlock;

        try {
            if (record.type === "slice") {
                const orig = record.originalData;
                if (!orig) {
                    return { success: false, errorMessage: "缺少切片恢复快照" };
                }

                // 1. 恢复源文档中的内容
                if (orig.wasDeleted) {
                    // 若原块被完全删除，重新插入回源文档
                    await insertBlockFn(
                        "markdown",
                        orig.originalKramdown,
                        orig.srcPreviousId,
                        orig.srcParentId
                    );
                } else {
                    // 若原块仅被扣减，恢复其完整 Kramdown
                    await updateBlockFn("markdown", orig.originalKramdown, orig.srcBlockId);
                }

                // 2. 删除目标文档中插入的新块
                if (orig.insertedBlockId) {
                    await deleteBlockFn(orig.insertedBlockId);
                }
            } else if (record.type === "move") {
                const moveData = record.moveData;
                // 逆向调用 moveBlock 将块搬回原位
                const moveOk = await moveBlockFn(
                    record.blockId,
                    moveData?.srcPreviousId,
                    moveData?.srcParentId
                );
                if (!moveOk) {
                    return { success: false, errorMessage: "逆向移动块失败" };
                }
            }

            // 3. 触发源文档与目标文档的领域缓存失效
            try {
                const invalidator = options.onInvalidateCache || globalCacheInvalidator;
                if (invalidator) {
                    if (record.sourceRootId) {
                        invalidator(record.sourceRootId);
                    }
                    if (record.targetRootId && record.targetRootId !== record.sourceRootId) {
                        invalidator(record.targetRootId);
                    }
                }
            } catch {
                // 忽略缓存模块在部分环境中的异常
            }

            return { success: true, record };
        } catch (err: any) {
            logError("回滚事务执行异常:", err);
            return {
                success: false,
                errorMessage: err?.message || String(err),
                record,
            };
        }
    }

    /**
     * 回滚栈顶事务
     */
    public async undoLatest(options?: {
        force?: boolean;
        getUpdatedFn?: (blockId: string) => Promise<string | null>;
        onInvalidateCache?: UndoCacheInvalidator;
        apiOverrides?: any;
    }): Promise<RollbackResult> {
        const top = this.peekUndoRecord();
        if (!top) {
            return { success: false, errorMessage: "当前会话暂无待撤销事务" };
        }
        const res = await this.rollback(top, options);
        if (res.success) {
            this.popUndoRecord();
        }
        return res;
    }

    private saveToSessionStorage(): void {
        try {
            if (typeof sessionStorage !== "undefined" && sessionStorage.setItem) {
                sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(this.undoStack));
            }
        } catch {
            // 忽略存储超限或受限环境
        }
    }

    private restoreFromSessionStorage(): void {
        try {
            if (typeof sessionStorage !== "undefined" && sessionStorage.getItem) {
                const data = sessionStorage.getItem(SESSION_STORAGE_KEY);
                if (data) {
                    const parsed = JSON.parse(data);
                    if (Array.isArray(parsed)) {
                        this.undoStack = parsed;
                    }
                }
            }
        } catch {
            this.undoStack = [];
        }
    }
}

/**
 * 默认单例实例
 */
export const timeCapsuleUndoManager = new TimeCapsuleUndoManager();
