import {
  buildBacklinkHeadingBlockPaths,
  buildDocumentBlockContext,
} from "./backlink-source-window-ordering.js";

/**
 * 组装反链数据拉取阶段结果：
 * - 快速路径（preferSourceWindowFastPath）：直接按文档精确顺序加载来源块并本地重建面包屑与源窗口，
 *   消除 N+1 次 /api/ref/getBacklinkDoc 树加载与 Lute 渲染开销；仅对未覆盖节点回退调用 getBatchBacklinkDoc。
 * - 兼容路径：沿用 getBatchBacklinkDoc -> 加载来源块 -> 挂载来源窗口流程。
 * @param {Object} [options] 参数对象
 * @param {string} [options.rootId] 当前文档 ID
 * @param {Array<Object>} [options.pageBacklinkBlockArray] 当前页反链块节点数组
 * @param {Object} [options.deps] 依赖注入（便于单测替换真实实现）
 * @param {Function} [options.deps.getBatchBacklinkDoc] 批量获取反链数据
 * @param {Function} [options.deps.loadOrderedBacklinkSourceWindowBlocks] 加载有序源文档块
 * @param {Function} [options.deps.attachBacklinkSourceWindows] 挂载来源窗口
 * @param {boolean} [options.deps.preferSourceWindowFastPath] 是否启用源窗口快速路径
 * @param {Function|null} [options.deps.consumeSourceWindowCacheHit] 读取并消费源窗口缓存命中状态
 * @returns {Promise<{rootId: string, backlinkDataArray: Array<Object>, usedCache: boolean}>}
 */
export async function buildBacklinkFetchStageResult({
  rootId,
  pageBacklinkBlockArray = [],
  deps = {},
} = {}) {
  const {
    getBatchBacklinkDoc,
    loadOrderedBacklinkSourceWindowBlocks,
    attachBacklinkSourceWindows,
    preferSourceWindowFastPath = false,
    consumeSourceWindowCacheHit = null,
  } = deps;

  if (
    preferSourceWindowFastPath &&
    Array.isArray(pageBacklinkBlockArray) &&
    pageBacklinkBlockArray.length > 0 &&
    typeof loadOrderedBacklinkSourceWindowBlocks === "function"
  ) {
    const seedBacklinkDataArray = pageBacklinkBlockArray.map((node) => ({
      backlinkBlock: node.block,
    }));
    const orderedBlocksByRootId = await loadOrderedBacklinkSourceWindowBlocks(
      seedBacklinkDataArray,
    );
    const usedSourceWindowCache = Boolean(consumeSourceWindowCacheHit?.());

    if (orderedBlocksByRootId && orderedBlocksByRootId.size > 0) {
      const documentContextByRootId = new Map();
      /** @type {Array<Record<string, any>>} */
      const localBacklinkDataArray = [];
      const fallbackNodes = [];

      for (const node of pageBacklinkBlockArray) {
        const block = node?.block;
        const sourceRootId = block?.root_id;
        const orderedBlocks = sourceRootId
          ? orderedBlocksByRootId.get(sourceRootId)
          : null;
        if (
          !block?.id ||
          !Array.isArray(orderedBlocks) ||
          orderedBlocks.length === 0
        ) {
          fallbackNodes.push(node);
          continue;
        }

        let context = documentContextByRootId.get(sourceRootId);
        if (!context) {
          context = buildDocumentBlockContext(orderedBlocks);
          documentContextByRootId.set(sourceRootId, context);
        }
        if (!context.blockById?.has(block.id)) {
          fallbackNodes.push(node);
          continue;
        }

        localBacklinkDataArray.push({
          id: block.id,
          dom: "",
          blockPaths: buildBacklinkHeadingBlockPaths(
            block.id,
            orderedBlocks,
            context,
          ),
          expand: true,
          type: block.type,
          backlinkBlock: block,
          contextBundle: node.contextBundle,
          targetBlocks: node.targetBlocks || [],
        });
      }

      attachBacklinkSourceWindows({
        backlinkDataArray: localBacklinkDataArray,
        backlinkBlockNodeArray: pageBacklinkBlockArray,
        orderedBlocksByRootId,
        documentContextByRootId,
      });

      const unresolvedNodes = [...fallbackNodes];
      const resolvedDataArray = [];
      const nodeByBlockId = new Map(
        pageBacklinkBlockArray
          .filter((node) => node?.block?.id)
          .map((node) => [node.block.id, node]),
      );
      for (const item of localBacklinkDataArray) {
        if (item.sourceWindows) {
          resolvedDataArray.push(item);
        } else {
          const matchedNode = nodeByBlockId.get(item.backlinkBlock?.id);
          if (matchedNode) {
            unresolvedNodes.push(matchedNode);
          }
        }
      }

      let usedApiCache = false;
      if (unresolvedNodes.length > 0 && typeof getBatchBacklinkDoc === "function") {
        const fallbackResult = await getBatchBacklinkDoc(unresolvedNodes);
        usedApiCache = Boolean(fallbackResult?.usedCache);
        const fallbackBacklinks = Array.isArray(fallbackResult?.backlinks)
          ? fallbackResult.backlinks
          : [];
        if (fallbackBacklinks.length > 0) {
          attachBacklinkSourceWindows({
            backlinkDataArray: fallbackBacklinks,
            backlinkBlockNodeArray: unresolvedNodes,
            orderedBlocksByRootId,
            documentContextByRootId,
          });
          resolvedDataArray.push(...fallbackBacklinks);
        }
      }

      return {
        rootId,
        backlinkDataArray: resolvedDataArray,
        usedCache: usedSourceWindowCache || usedApiCache,
      };
    }
  }

  const backlinkCacheData = await getBatchBacklinkDoc();
  const backlinkDataArray = backlinkCacheData.backlinks;
  const usedCache = backlinkCacheData.usedCache;

  const orderedBlocksByRootId = await loadOrderedBacklinkSourceWindowBlocks(
    backlinkDataArray,
  );
  attachBacklinkSourceWindows({
    backlinkDataArray,
    backlinkBlockNodeArray: pageBacklinkBlockArray,
    orderedBlocksByRootId,
  });

  return {
    rootId,
    backlinkDataArray,
    usedCache,
  };
}
