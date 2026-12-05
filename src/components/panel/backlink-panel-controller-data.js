export function createBacklinkPanelDataCoordinator({
  state,
  getBacklinkPanelRenderData,
  refreshBacklinkPreview,
  // 渲染数据刷新成功后的显式回调（如筛选条件持久化）。
  // 持久化必须走显式调用：此前依赖的 `state.queryParams = state.queryParams` 对同一
  // 对象引用不产生 Svelte invalidation，零依赖的 `$:` 响应式语句也只在初始化时执行一次。
  onRenderDataUpdated = () => {},
  // 异步流程代际守卫（可选，未传时不做防护，兼容旧测试）
  dataGeneration = null,
} = {}) {
  async function updateRenderData(generation = null) {
    // 独立调用时自行取号；被 initBaseData 等已取号流程调用时复用调用方的代号。
    // 防御非数字入参（如 DOM 事件对象被模板直传 on:change={updateRenderData}）
    const generationToken =
      (typeof generation === "number" ? generation : null) ??
      (dataGeneration ? dataGeneration.next() : 0);

    try {
      const nextRenderData = await getBacklinkPanelRenderData(
        state.backlinkFilterPanelBaseData,
        state.queryParams,
      );
      if (dataGeneration && !dataGeneration.isCurrent(generationToken)) {
        // 过期流程：新初始化已启动，放弃写入陈旧渲染数据并跳过预览重建
        return;
      }
      state.backlinkFilterPanelRenderData = nextRenderData;
      if (!state.backlinkFilterPanelRenderData || state.backlinkFilterPanelRenderData.rootId !== state.rootId) {
        return;
      }

      refreshBacklinkPreview();
      onRenderDataUpdated();
    } catch (error) {
      if (dataGeneration && !dataGeneration.isCurrent(generationToken)) {
        return;
      }
      console?.error?.("[backlink-manager] updateRenderData failed:", error);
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

  return {
    updateRenderData,
  };
}
