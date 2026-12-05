import { CacheManager } from "@/config/CacheManager";
import { IPanelRenderFilterQueryParams, BacklinkPanelFilterCriteria } from "@/models/backlink-model";
import { getBlockAttrs, setBlockAttrs } from "@/utils/api";
import Instance from "@/utils/Instance";
import { SettingService } from "./SettingService";
import { mergeObjects } from "@/utils/object-util";
import { criteriaJsonReplacer, normalizeCriteriaQueryParamsSets } from "./criteria-serialize";
import { logError } from "@/utils/logger";

const BACKLINK_FILTER_PANEL_LAST_CRITERIA_ATTRIBUTE_KEY = "custom-backlink-filter-panel-last-criteria";
export const DOCUMENT_BOTTOM_SHOW_BACKLINK_FILTER_PANEL_ATTRIBUTE_KEY = "custom-document-bottom-show-backlink-filter-panel";

export class BacklinkFilterPanelAttributeService {
    public static get ins(): BacklinkFilterPanelAttributeService {
        return Instance.get(BacklinkFilterPanelAttributeService);
    }

    public async getPanelCriteria(rootId: string): Promise<BacklinkPanelFilterCriteria> {
        let documentPanelCriteria = CacheManager.ins.getBacklinkFilterPanelLastCriteria(rootId);
        let defaultQueryParams = this.getDefaultQueryParams();
        let queryParams: IPanelRenderFilterQueryParams;

        if (documentPanelCriteria) {
            documentPanelCriteria.queryParams.pageNum = 1;
            normalizeCriteriaQueryParamsSets(documentPanelCriteria.queryParams);
            queryParams = mergeObjects(documentPanelCriteria.queryParams, defaultQueryParams);
        } else {
            let attrsMap = await getBlockAttrs(rootId);
            if (attrsMap && Object.keys(attrsMap).includes(BACKLINK_FILTER_PANEL_LAST_CRITERIA_ATTRIBUTE_KEY)) {
                let json = attrsMap[BACKLINK_FILTER_PANEL_LAST_CRITERIA_ATTRIBUTE_KEY];
                // 块属性可能被用户手动改坏，解析失败时按无历史条件处理
                try {
                    let parseObject = JSON.parse(json) as BacklinkPanelFilterCriteria;
                    if ("queryParams" in parseObject) {
                        documentPanelCriteria = parseObject;
                        normalizeCriteriaQueryParamsSets(documentPanelCriteria.queryParams);
                        parseObject.queryParams.backlinkKeywordStr = "";
                        queryParams = mergeObjects(documentPanelCriteria.queryParams, defaultQueryParams);
                    }
                } catch (e) {
                    logError(`反链面板 解析历史筛选条件失败 rootId: ${rootId}`, e);
                }
            }
            if (!documentPanelCriteria) {
                queryParams = defaultQueryParams;
                documentPanelCriteria = new BacklinkPanelFilterCriteria();
                queryParams.includeDocumentIds = new Set<string>();
                queryParams.excludeDocumentIds = new Set<string>();
            }
            documentPanelCriteria.queryParams = queryParams;
            CacheManager.ins.setBacklinkFilterPanelLastCriteria(rootId, documentPanelCriteria);
        }

        // 切断与缓存对象的 Set 引用共享（mergeObjects 浅拷贝会按引用传递 Set），
        // 避免 UI 侧直接突变缓存中的集合
        queryParams.includeDocumentIds = new Set<string>(queryParams.includeDocumentIds ?? []);
        queryParams.excludeDocumentIds = new Set<string>(queryParams.excludeDocumentIds ?? []);

        documentPanelCriteria.queryParams = queryParams;
        return documentPanelCriteria;
    }

    public async updatePanelCriteria(rootId: string, criteria: BacklinkPanelFilterCriteria) {
        if (!rootId) {
            return;
        }
        // 持久化前剥离临时状态：关键词与 pageNum 不落盘（读取端关键词清空、pageNum 固定重置为 1）
        const criteriaToPersist: BacklinkPanelFilterCriteria = JSON.parse(
            JSON.stringify(criteria, criteriaJsonReplacer),
        );
        criteriaToPersist.queryParams.backlinkKeywordStr = "";
        criteriaToPersist.queryParams.pageNum = 1;

        let lastCriteria = await this.getPanelCriteria(rootId);
        let lastCriteriaJson: string;
        try {
            // 与持久化口径对齐后再比较：关键词与 pageNum 均为临时状态，不参与变更检测
            lastCriteria.queryParams.pageNum = 1;
            lastCriteria.queryParams.backlinkKeywordStr = "";
            lastCriteriaJson = JSON.stringify(lastCriteria, criteriaJsonReplacer);
        } catch (e) {
            // lastCriteria 含不可序列化字段时跳过本轮去重比较，直接走持久化
            logError("反链面板 序列化历史筛选条件失败", e);
            lastCriteriaJson = "";
        }
        if (lastCriteriaJson && JSON.stringify(criteriaToPersist) === lastCriteriaJson) {
            return;
        }

        CacheManager.ins.setBacklinkFilterPanelLastCriteria(rootId, criteria);

        let attrs: Record<string, string> = {};
        attrs[BACKLINK_FILTER_PANEL_LAST_CRITERIA_ATTRIBUTE_KEY] = JSON.stringify(criteriaToPersist);
        await setBlockAttrs(rootId, attrs);
    }

    public async updateDocumentBottomShowPanel(rootId: string, value: number) {
        if (!rootId) {
            return;
        }
        let valueStr = value ? String(value) : "";
        let attrs: Record<string, string> = {};
        attrs[DOCUMENT_BOTTOM_SHOW_BACKLINK_FILTER_PANEL_ATTRIBUTE_KEY] = valueStr;
        await setBlockAttrs(rootId, attrs);
    }

    getDefaultQueryParams(): IPanelRenderFilterQueryParams {
        let settingConfig = SettingService.ins.SettingConfig;
        let backlinkBlockSortMethod = "modifiedDesc";
        let pageSize = 8;
        if (settingConfig) {
            backlinkBlockSortMethod = settingConfig.backlinkBlockSortMethod || backlinkBlockSortMethod;
            pageSize = settingConfig.pageSize || pageSize;
        }
        return {
            pageNum: 1,
            pageSize: pageSize,
            backlinkBlockSortMethod: backlinkBlockSortMethod as BlockSortMethod,
            backlinkKeywordStr: "",
            includeDocumentIds: new Set<string>(),
            excludeDocumentIds: new Set<string>(),
        } as IPanelRenderFilterQueryParams;
    }
}
