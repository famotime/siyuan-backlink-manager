/**
 * 按键串行化执行器：同一 key 的异步任务严格串行（后发任务等待前序任务完成后执行），
 * 不同 key 之间互不阻塞。用于消除「同一目标被并发触发两次、各自 await 中间态导致
 * 交错挂载/销毁」的竞态，如文档底部反链面板的 switch-protyle + loaded-protyle-static
 * 双事件并发刷新。
 */
export interface KeyedPromiseQueue {
    /**
     * 以 key 为单位串行执行任务。同一 key：后发任务会等前序任务落定（含失败）后再执行；
     * 前序任务失败不会阻断后序任务。不同 key：并行执行。
     */
    run<T>(key: object | string, task: () => Promise<T>): Promise<T>;
}

export function createKeyedPromiseQueue(): KeyedPromiseQueue {
    // key 用 WeakMap 支持 HTMLElement 等可被回收的对象；字符串 key 走普通 Map
    const chainsByObjectKey = new WeakMap<object, Promise<unknown>>();
    const chainsByStringKey = new Map<string, Promise<unknown>>();

    function getChain(key: object | string): Promise<unknown> | undefined {
        if (typeof key === "string") {
            return chainsByStringKey.get(key);
        }
        return chainsByObjectKey.get(key);
    }

    function setChain(key: object | string, chain: Promise<unknown>) {
        if (typeof key === "string") {
            chainsByStringKey.set(key, chain);
            return;
        }
        chainsByObjectKey.set(key, chain);
    }

    function run<T>(key: object | string, task: () => Promise<T>): Promise<T> {
        // 前序任务失败只影响自身结果，不阻断后序任务
        const previous = getChain(key) ?? Promise.resolve();
        const current = previous.catch(() => {}).then(task);
        setChain(key, current);
        // 任务落定后若链尾仍是自身则摘除，避免长期持有引用
        const finalize = () => {
            if (getChain(key) === current) {
                if (typeof key === "string") {
                    chainsByStringKey.delete(key);
                } else {
                    chainsByObjectKey.delete(key);
                }
            }
        };
        current.then(finalize, finalize);
        return current;
    }

    return {
        run,
    };
}
