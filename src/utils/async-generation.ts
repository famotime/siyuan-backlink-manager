/**
 * 异步流程代际守卫：为「多入口 fire-and-forget」的异步流水线提供过期写入防护。
 *
 * 典型场景：面板初始化（initBaseData）可由文档切换 / 聚焦刷新 / 手动刷新并发触发，
 * 旧的慢请求返回后不得覆盖新流程已写入的状态。取号后每个 await 都需校验代号，
 * 过期即放弃后续写入（新流程必然重新取号并覆盖同一批状态字段）。
 */
export interface GenerationToken {
    /** 取一个新代号：会使之前所有未完成的流程过期 */
    next(): number;
    /** 校验代号是否仍是最新流程 */
    isCurrent(generation: number): boolean;
    /** 使当前所有在途流程过期（如面板销毁时），返回新代号 */
    invalidate(): number;
}

export function createGenerationToken(): GenerationToken {
    let current = 0;
    return {
        next() {
            current += 1;
            return current;
        },
        isCurrent(generation: number) {
            return generation === current;
        },
        invalidate() {
            current += 1;
            return current;
        },
    };
}
