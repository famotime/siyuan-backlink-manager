import {
  buildTreeOrderedBlocks,
  compareBlocksByDocumentOrder,
  getDocOrderMapByRootId,
  getKramdownOrderMapByRootId,
  getSiblingOrderMapByParentId,
  hasCompleteDocumentOrder,
} from "./backlink-source-window-ordering.js";

function buildSourceWindowRootIds(backlinkDataArray = []) {
  const rootIdSet = new Set();
  for (const backlinkData of backlinkDataArray) {
    const rootId = backlinkData?.backlinkBlock?.root_id;
    if (rootId) {
      rootIdSet.add(rootId);
    }
  }
  return Array.from(rootIdSet);
}

export function generateBacklinkSourceWindowBlockArraySql(rootIdArray = []) {
  if (!Array.isArray(rootIdArray) || rootIdArray.length <= 0) {
    return "";
  }

  const rootIdListSql = rootIdArray.map((rootId) => `'${rootId}'`).join(", ");
  return `SELECT id, root_id, parent_id, type, subtype, content, sort FROM blocks WHERE root_id IN (${rootIdListSql}) AND type != 'd' LIMIT 999999999;`;
}

function hasCompleteChildFallbackOrder(childBlocks = [], fallbackIndexMap = new Map()) {
  if (!Array.isArray(childBlocks) || childBlocks.length <= 1) {
    return true;
  }
  const seenIndices = new Set();
  for (const childBlock of childBlocks) {
    const idx = fallbackIndexMap.get(childBlock?.id);
    if (!Number.isFinite(idx) || seenIndices.has(idx)) {
      return false;
    }
    seenIndices.add(idx);
  }
  return true;
}

/**
 * @param {Object} [options] 参数对象
 * @param {Array<Object>} [options.backlinkDataArray] 反链数据数组
 * @param {Object} [options.deps] 依赖注入
 * @param {Function} [options.deps.queryDocumentBlocksByRootIds] 按 rootId 批量查询文档块
 * @param {Function} [options.deps.getDocBlocksOrders] 获取文档真实前序块列表
 * @param {Function|null} [options.deps.getCachedDocBlocksOrders] 读取文档块序缓存
 * @param {Function|null} [options.deps.onDocBlocksOrdersLoaded] 回写文档块序缓存
 * @param {Map|null} [options.deps.preloadedDocOrderMapByRootId] 已预取的文档块序映射
 * @param {Function|null} [options.deps.getCachedOrderedBlocksByRootId] 读取文档有序块缓存
 * @param {Function|null} [options.deps.onOrderedBlocksBuilt] 回写文档有序块缓存
 * @param {Function} [options.deps.getBlockIndexMap] 批量获取块索引（回退）
 * @param {Function} [options.deps.getChildBlocks] 获取子块顺序（回退）
 * @param {Function} [options.deps.getBlockKramdown] 获取块 kramdown（回退）
 */
export async function loadOrderedBacklinkSourceWindowBlocks({
  backlinkDataArray = [],
  deps = {},
} = {}) {
  const {
    queryDocumentBlocksByRootIds,
    getDocBlocksOrders,
    getCachedDocBlocksOrders = null,
    onDocBlocksOrdersLoaded = null,
    preloadedDocOrderMapByRootId = null,
    getCachedOrderedBlocksByRootId = null,
    onOrderedBlocksBuilt = null,
    getBlockIndexMap,
    getChildBlocks,
    getBlockKramdown,
  } = deps;
  const rootIdArray = buildSourceWindowRootIds(backlinkDataArray);
  if (rootIdArray.length <= 0) {
    return new Map();
  }

  const orderedBlocksByRootId = new Map();
  const uncachedRootIdArray = [];

  for (const rootId of rootIdArray) {
    const cachedBlocks =
      typeof getCachedOrderedBlocksByRootId === "function"
        ? getCachedOrderedBlocksByRootId(rootId)
        : null;
    if (Array.isArray(cachedBlocks) && cachedBlocks.length > 0) {
      orderedBlocksByRootId.set(rootId, cachedBlocks);
    } else {
      uncachedRootIdArray.push(rootId);
    }
  }

  if (
    uncachedRootIdArray.length <= 0 ||
    typeof queryDocumentBlocksByRootIds !== "function"
  ) {
    return orderedBlocksByRootId;
  }

  // 并行拉取 SQL 文档块与文档精确块序，消除串行等待
  const docOrderPromise =
    typeof getDocBlocksOrders === "function" || typeof getCachedDocBlocksOrders === "function"
      ? getDocOrderMapByRootId(uncachedRootIdArray, {
          getDocBlocksOrders,
          getCachedDocBlocksOrders,
          onDocBlocksOrdersLoaded,
        })
      : Promise.resolve(new Map());

  const [documentBlockArrayRaw, fetchedDocOrderMapByRootId] = await Promise.all([
    queryDocumentBlocksByRootIds(uncachedRootIdArray),
    docOrderPromise,
  ]);

  const documentBlockArray = documentBlockArrayRaw || [];
  if (!Array.isArray(documentBlockArray) || documentBlockArray.length <= 0) {
    return orderedBlocksByRootId;
  }

  const uncachedBlocksByRootId = new Map();
  for (const block of documentBlockArray) {
    const rootId = block?.root_id;
    if (!rootId) {
      continue;
    }

    let blockArray = uncachedBlocksByRootId.get(rootId);
    if (!blockArray) {
      blockArray = [];
      uncachedBlocksByRootId.set(rootId, blockArray);
    }
    blockArray.push(block);
  }

  // 优先用文档级精确块序直接排序，完全绕过 getBlocksIndexes / getBlockKramdown / getChildBlocks
  const unresolvedRootIdArray = [];
  for (const [rootId, blockArray] of uncachedBlocksByRootId.entries()) {
    const docOrderMap =
      fetchedDocOrderMapByRootId.get(rootId) ||
      preloadedDocOrderMapByRootId?.get?.(rootId);
    if (docOrderMap && hasCompleteDocumentOrder(blockArray, docOrderMap)) {
      blockArray.forEach((block) => {
        block.__backlinkSourceDocumentOrder = docOrderMap.get(block.id);
      });
      blockArray.sort((blockA, blockB) =>
        compareBlocksByDocumentOrder(blockA, blockB, docOrderMap),
      );
      orderedBlocksByRootId.set(rootId, blockArray);
      onOrderedBlocksBuilt?.(rootId, blockArray);
      continue;
    }
    unresolvedRootIdArray.push(rootId);
  }

  if (unresolvedRootIdArray.length <= 0) {
    return orderedBlocksByRootId;
  }

  const unresolvedBlockIds = [];
  for (const rootId of unresolvedRootIdArray) {
    for (const block of uncachedBlocksByRootId.get(rootId) || []) {
      unresolvedBlockIds.push(block.id);
    }
  }

  const indexMap =
    typeof getBlockIndexMap === "function" && unresolvedBlockIds.length > 0
      ? await getBlockIndexMap(unresolvedBlockIds)
      : new Map();

  // 文档序完整性只计算一次，避免同一份数据在筛选与排序两个阶段重复扫描
  const completeOrderMapByRootId = new Map();
  for (const rootId of unresolvedRootIdArray) {
    const blockArray = uncachedBlocksByRootId.get(rootId);
    completeOrderMapByRootId.set(rootId, hasCompleteDocumentOrder(blockArray, indexMap));
  }
  const incompleteRootIdArray = unresolvedRootIdArray.filter(
    (rootId) => !completeOrderMapByRootId.get(rootId),
  );
  const kramdownOrderMapByRootId = await getKramdownOrderMapByRootId(
    incompleteRootIdArray,
    { getBlockKramdown },
  );

  for (const rootId of unresolvedRootIdArray) {
    const blockArray = uncachedBlocksByRootId.get(rootId);
    if (completeOrderMapByRootId.get(rootId)) {
      blockArray.forEach((block) => {
        block.__backlinkSourceDocumentOrder = indexMap.get(block.id);
      });
      blockArray.sort((blockA, blockB) =>
        compareBlocksByDocumentOrder(blockA, blockB, indexMap),
      );
      orderedBlocksByRootId.set(rootId, blockArray);
      onOrderedBlocksBuilt?.(rootId, blockArray);
      continue;
    }

    const docOrderMap =
      fetchedDocOrderMapByRootId.get(rootId) ||
      preloadedDocOrderMapByRootId?.get?.(rootId);
    const kramdownOrderMap = kramdownOrderMapByRootId.get(rootId) || new Map();
    const fallbackIndexMap = new Map();
    for (const block of blockArray) {
      const docOrder = docOrderMap?.get?.(block.id);
      if (Number.isFinite(docOrder)) {
        fallbackIndexMap.set(block.id, docOrder);
        continue;
      }
      const explicitIndex = indexMap.get(block.id);
      if (Number.isFinite(explicitIndex)) {
        fallbackIndexMap.set(block.id, explicitIndex);
        continue;
      }
      const kramdownIndex = kramdownOrderMap.get(block.id);
      if (Number.isFinite(kramdownIndex)) {
        fallbackIndexMap.set(block.id, kramdownIndex);
      }
    }

    // 仅对存在多个子块且尚无完整独立顺序索引的父块查询真实子块顺序，避免无谓的 getChildBlocks 调用
    const childrenByParentId = new Map();
    for (const block of blockArray) {
      const parentId = block?.parent_id;
      if (!parentId) {
        continue;
      }
      let children = childrenByParentId.get(parentId);
      if (!children) {
        children = [];
        childrenByParentId.set(parentId, children);
      }
      children.push(block);
    }
    const candidateParentIds = Array.from(childrenByParentId.entries())
      .filter(([, children]) =>
        children.length > 1 && !hasCompleteChildFallbackOrder(children, fallbackIndexMap),
      )
      .map(([parentId]) => parentId);
    const siblingOrderMapByParentId = await getSiblingOrderMapByParentId(candidateParentIds, {
      getChildBlocks,
    });
    const orderedBlocks = buildTreeOrderedBlocks(
      blockArray,
      rootId,
      fallbackIndexMap,
      siblingOrderMapByParentId,
    );
    orderedBlocks.forEach((block, order) => {
      block.__backlinkSourceDocumentOrder = order;
    });
    blockArray.length = 0;
    blockArray.push(...orderedBlocks);
    orderedBlocksByRootId.set(rootId, blockArray);
    onOrderedBlocksBuilt?.(rootId, blockArray);
  }

  return orderedBlocksByRootId;
}
