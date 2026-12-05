/** @param {any} [options] */
export function createBacklinkPanelInitCoordinator({
  state,
  SettingService,
  BacklinkFilterPanelAttributeService,
  buildBacklinkPanelInitStrategy,
  getBacklinkPanelData,
  resolveBacklinkPanelRefreshRootId,
  CacheManager,
  clearBacklinkProtyleList,
  updateRenderData,
  envConfig,
  // 异步流程代际守卫：initBaseData 可由文档切换 / 聚焦刷新 / 手动刷新并发触发，
  // 慢的旧请求返回后不得覆盖新流程写入的状态（可选，未传时不做防护，兼容旧测试）
  dataGeneration = null,
} = {}) {
  async function loadBacklinkPanelBaseData(generation = null) {
    if (!state.rootId) {
      return null;
    }

    // 独立调用时自行取号；被 initBaseData 等已取号流程调用时复用调用方的代号。
    // 防御非数字入参，保证未传参时必定取新号
    const generationToken =
      (typeof generation === "number" ? generation : null) ??
      (dataGeneration ? dataGeneration.next() : 0);

    const settingConfig = SettingService.ins.SettingConfig;
    state.showBacklinkProtyleBreadcrumb =
      settingConfig?.showBacklinkProtyleBreadcrumb ?? false;

    const baseData = await getBacklinkPanelData({
      rootId: state.rootId,
    });
    if (dataGeneration && !dataGeneration.isCurrent(generationToken)) {
      // 过期流程：新初始化已启动，放弃写入陈旧基础数据
      return null;
    }

    state.backlinkFilterPanelBaseData = baseData;
    state.displayHintPanelBaseDataCacheUsage = Boolean(
      baseData?.userCache,
    );

    return baseData;
  }

  async function initBaseData() {
    if (!state.rootId) {
      return;
    }
    const generation = dataGeneration ? dataGeneration.next() : 0;
    const initStrategy = buildBacklinkPanelInitStrategy({
      previousRootId: state.previousRootId,
      rootId: state.rootId,
      hasQueryParams: Boolean(state.queryParams),
    });

    clearBacklinkProtyleList();
    if (initStrategy.resetDocumentActiveIndexes) {
      state.backlinkDocumentActiveIndexMap.clear();
    }

    state.previousRootId = state.rootId;
    try {
      await loadBacklinkPanelBaseData(generation);
      if (dataGeneration && !dataGeneration.isCurrent(generation)) {
        return;
      }

      const defaultPanelCriteria =
        await BacklinkFilterPanelAttributeService.ins.getPanelCriteria(state.rootId);
      if (dataGeneration && !dataGeneration.isCurrent(generation)) {
        return;
      }

      if (!initStrategy.reuseExistingQueryParams) {
        state.queryParams = defaultPanelCriteria.queryParams;
        state.queryParams.pageNum = 1;
      }
      // reuseExistingQueryParams 分支：沿用现有 state.queryParams（引用未变，无需赋值）

      await updateRenderData(generation);
    } catch (error) {
      if (dataGeneration && !dataGeneration.isCurrent(generation)) {
        return;
      }
      console?.error?.("[backlink-manager] initBaseData failed:", error);
      if (!state.backlinkFilterPanelRenderData || state.backlinkFilterPanelRenderData.rootId !== state.rootId) {
        state.backlinkFilterPanelRenderData = {
          rootId: state.rootId,
          backlinkDataArray: [],
          backlinkDocumentCount: 0,
          backlinkBlockNodeArray: [],
          backlinkDocumentArray: [],
          pageNum: 0,
          pageSize: 0,
          totalPage: 0,
          usedCache: false,
        };
      }
    }
  }

  function refreshBacklinkPanelToCurrentMainDocument() {
    const nextRootId = resolveBacklinkPanelRefreshRootId({
      currentTab: state.currentTab,
      fallbackRootId: state.rootId,
      fallbackLastViewedDocId: envConfig?.lastViewedDocId,
    });
    if (!nextRootId) {
      return;
    }

    state.rootId = nextRootId;
    state.focusBlockId = null;
    CacheManager.ins.deleteBacklinkPanelAllCache(nextRootId);
    initBaseData();
  }

  return {
    loadBacklinkPanelBaseData,
    initBaseData,
    refreshBacklinkPanelToCurrentMainDocument,
  };
}
