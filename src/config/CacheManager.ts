import type { BacklinkPanelFilterCriteria, IBacklinkFilterPanelData } from "../models/backlink-model.ts";
import { CacheUtil, generateKey } from "../utils/cache-util.ts";
import Instance from "../utils/Instance.ts";


// 注意：DESTROY_BACKLINK_TAB_CACHE_KEY 仅作为内存缓存 key（不落盘），拼写可安全修正
const DESTROY_BACKLINK_TAB_CACHE_KEY = "DESTROY_BACKLINK_TAB_CACHE_KEY"

export class CacheManager {


    public static get ins(): CacheManager {
        return Instance.get(CacheManager);
    }

    private backlinkPanelBaseDataCache: CacheUtil = new CacheUtil();
    private backlinkDocApiDataCache: CacheUtil = new CacheUtil();
    private docBlocksOrdersCache: CacheUtil = new CacheUtil();
    private orderedSourceWindowBlocksCache: CacheUtil = new CacheUtil();
    private backlinkFilterPanelLastCriteriaCache: CacheUtil = new CacheUtil();
    // 独立页签销毁记录缓存：服务于 issue #23 的「新窗口打开页签恢复」休眠方案（读取端在 TabService 中暂时注释）
    private backlinkDestroyTabDocIdCache: CacheUtil = new CacheUtil();

    // 毫秒
    private dayTtl: number = 24 * 60 * 60 * 1000;



    public setBacklinkPanelBaseData(rootId: string, value: IBacklinkFilterPanelData, ttlSeconds: number) {
        this.backlinkPanelBaseDataCache.set(rootId, value, ttlSeconds * 1000);
    }
    public getBacklinkPanelBaseData(rootId: string): IBacklinkFilterPanelData {
        return this.backlinkPanelBaseDataCache.get(rootId);
    }
    public deleteBacklinkPanelBaseData(rootId: string) {
        this.backlinkPanelBaseDataCache.delete(rootId);
    }

    // 注意：set/get 必须使用同一结构的 key（defId:refTreeId:keyword），
    // 否则缓存只写不中；deleteBacklinkDocApiData 依赖 key 以 defId 开头做前缀清理
    public setBacklinkDocApiData(defId: string, refTreeId: string, keyword: string, value: any, ttlSeconds: number) {
        let key = generateKey(defId, refTreeId, keyword);
        this.backlinkDocApiDataCache.set(key, value, ttlSeconds * 1000);
    }
    public getBacklinkDocApiData(defId: string, refTreeId: string, keyword: string): any {
        let key = generateKey(defId, refTreeId, keyword);
        return this.backlinkDocApiDataCache.get(key);
    }
    public deleteBacklinkDocApiData(defId: string,) {
        this.backlinkDocApiDataCache.clearByPrefix(defId);
    }

    public setDocBlocksOrders(rootId: string, orders: string[], ttlSeconds: number) {
        if (!rootId || ttlSeconds <= 0) {
            return;
        }
        this.docBlocksOrdersCache.set(rootId, orders, ttlSeconds * 1000);
    }
    public getDocBlocksOrders(rootId: string): string[] | null {
        if (!rootId) {
            return null;
        }
        return this.docBlocksOrdersCache.get(rootId);
    }

    public setOrderedSourceWindowBlocks(rootId: string, blocks: any[], ttlSeconds: number) {
        if (!rootId || ttlSeconds <= 0) {
            return;
        }
        this.orderedSourceWindowBlocksCache.set(rootId, blocks, ttlSeconds * 1000);
    }
    public getOrderedSourceWindowBlocks(rootId: string): any[] | null {
        if (!rootId) {
            return null;
        }
        return this.orderedSourceWindowBlocksCache.get(rootId);
    }

    public invalidateDocumentStructureCaches(rootId: string) {
        if (!rootId) {
            return;
        }
        this.docBlocksOrdersCache.delete(rootId);
        this.orderedSourceWindowBlocksCache.delete(rootId);
    }

    public deleteBacklinkPanelAllCache(rootId: string) {
        this.deleteBacklinkPanelBaseData(rootId);
        this.deleteBacklinkDocApiData(rootId);
        this.invalidateDocumentStructureCaches(rootId);
    }

    private debounceInvalidateTimers: Map<string, any> = new Map();

    /**
     * 领域级缓存防抖失效方法，防止高频连续操作引发的缓存击穿与事件风暴
     */
    public invalidateDocumentBacklinkCaches(rootId: string, debounceMs: number = 300) {
        if (!rootId) return;
        if (this.debounceInvalidateTimers.has(rootId)) {
            clearTimeout(this.debounceInvalidateTimers.get(rootId));
        }
        const timer = setTimeout(() => {
            this.deleteBacklinkPanelAllCache(rootId);
            this.debounceInvalidateTimers.delete(rootId);
        }, debounceMs);
        this.debounceInvalidateTimers.set(rootId, timer);
    }

    public clearPendingInvalidations() {
        for (const timer of this.debounceInvalidateTimers.values()) {
            clearTimeout(timer);
        }
        this.debounceInvalidateTimers.clear();
    }


    public setBacklinkFilterPanelLastCriteria(rootId: string, value: BacklinkPanelFilterCriteria) {
        this.backlinkFilterPanelLastCriteriaCache.set(rootId, value, this.dayTtl);
    }
    public getBacklinkFilterPanelLastCriteria(rootId: string): BacklinkPanelFilterCriteria {
        return this.backlinkFilterPanelLastCriteriaCache.get(rootId);
    }

    public addBacklinkDestroyTabDocId(docId: string) {
        this.backlinkDestroyTabDocIdCache.setByPrefix(DESTROY_BACKLINK_TAB_CACHE_KEY, docId, docId, 2 * 3600 * 1000);
    }

    public getAndRemoveBacklinkDestroyTabDocIdArray(): string[] {
        return this.backlinkDestroyTabDocIdCache.popByPrefix(DESTROY_BACKLINK_TAB_CACHE_KEY);
    }
}