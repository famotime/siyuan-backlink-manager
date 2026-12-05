import {
  getSiblingOrderMapByParentId,
  mapWithConcurrency,
  sortBlocksByParentSiblingOrder,
} from "./backlink-source-window-ordering.js";

function buildExpandedSiblingBlocks(siblingList = [], currentIndex = -1) {
  if (!Array.isArray(siblingList) || currentIndex < 0) {
    return { beforeSiblingBlocks: [], afterSiblingBlocks: [] };
  }

  return {
    beforeSiblingBlocks: siblingList.slice(0, Math.max(currentIndex - 1, 0)),
    afterSiblingBlocks: siblingList.slice(currentIndex + 2),
  };
}

function getSiblingParentId(backlinkBlock) {
  if (backlinkBlock?.parentBlockType === "i") {
    return backlinkBlock.parentListItemParentId || backlinkBlock.parent_id;
  }
  return backlinkBlock?.parent_id;
}

function getSiblingCurrentBlockId(backlinkBlock) {
  if (backlinkBlock?.parentBlockType === "i") {
    return backlinkBlock.parent_id;
  }
  return backlinkBlock?.id;
}

async function enrichSiblingListItemBlocks(siblingBlockArray = [], deps) {
  const {
    generateGetListItemSubMarkdownArraySql,
    getBlockKramdown,
    getBlockKramdowns,
    sql,
    isStrNotBlank,
  } = deps;

  const listItemIdSet = new Set();
  for (const siblingBlock of siblingBlockArray) {
    if (siblingBlock?.type === "i") {
      listItemIdSet.add(siblingBlock.id);
    }
  }
  if (listItemIdSet.size <= 0 || !generateGetListItemSubMarkdownArraySql) {
    return;
  }

  const subMarkdownSql = generateGetListItemSubMarkdownArraySql(
    Array.from(listItemIdSet),
  );
  if (!isStrNotBlank?.(subMarkdownSql)) {
    return;
  }

  const subMarkdownArray = (await sql(subMarkdownSql)) || [];
  const parentInAttrMap = new Map();
  const subMarkdownMap = new Map();
  const subInAttrMap = new Map();

  for (const parentListItemBlock of subMarkdownArray) {
    parentInAttrMap.set(
      parentListItemBlock.parent_id,
      parentListItemBlock.parentInAttrConcat,
    );
    subMarkdownMap.set(parentListItemBlock.parent_id, parentListItemBlock.subMarkdown);
    subInAttrMap.set(
      parentListItemBlock.parent_id,
      parentListItemBlock.subInAttrConcat,
    );
  }

  for (const siblingBlock of siblingBlockArray) {
    if (siblingBlock?.type !== "i") {
      continue;
    }
    siblingBlock.parentInAttrConcat = parentInAttrMap.get(siblingBlock.id);
    siblingBlock.subMarkdown = subMarkdownMap.get(siblingBlock.id);
    siblingBlock.subInAttrConcat = subInAttrMap.get(siblingBlock.id);
  }

  const hasBatchKramdown = typeof getBlockKramdowns === "function";
  const hasSingleKramdown = typeof getBlockKramdown === "function";
  if (!hasBatchKramdown && !hasSingleKramdown) {
    return;
  }

  const siblingBlockById = new Map(
    siblingBlockArray
      .filter((item) => item?.id)
      .map((item) => [item.id, item]),
  );
  const allListItemIds = Array.from(listItemIdSet);
  const unresolvedIds = [];

  if (hasBatchKramdown) {
    let kramdownMap = null;
    try {
      kramdownMap = await getBlockKramdowns(allListItemIds);
    } catch {
      kramdownMap = null;
    }
    if (kramdownMap && typeof kramdownMap === "object") {
      for (const listItemId of allListItemIds) {
        const renderMarkdown = kramdownMap[listItemId] || "";
        const siblingBlock = siblingBlockById.get(listItemId);
        if (renderMarkdown && siblingBlock) {
          siblingBlock.renderMarkdown = renderMarkdown;
        } else if (!renderMarkdown) {
          unresolvedIds.push(listItemId);
        }
      }
    } else {
      unresolvedIds.push(...allListItemIds);
    }
  } else {
    unresolvedIds.push(...allListItemIds);
  }

  if (hasSingleKramdown && unresolvedIds.length > 0) {
    await mapWithConcurrency(
      unresolvedIds,
      10,
      async (listItemId) => {
        const result = await getBlockKramdown(listItemId);
        const renderMarkdown = result?.kramdown || "";
        if (!renderMarkdown) {
          return;
        }

        const siblingBlock = siblingBlockById.get(listItemId);
        if (siblingBlock) {
          siblingBlock.renderMarkdown = renderMarkdown;
        }
      },
    );
  }
}

function hasCompleteSiblingOrder(siblingList = [], orderMap = null) {
  if (!orderMap || typeof orderMap.get !== "function" || siblingList.length <= 1) {
    return false;
  }
  for (const block of siblingList) {
    if (!Number.isFinite(orderMap.get(block?.id))) {
      return false;
    }
  }
  return true;
}

export async function getSiblingBlockGroupArray(queryParams, deps) {
  const {
    generateGetBacklinkSiblingBlockArraySql,
    generateGetListItemSubMarkdownArraySql,
    getBlockKramdown,
    getBlockKramdowns,
    getChildBlocks,
    docOrdersByRootId = null,
    docOrdersPromise = null,
    sql,
    isArrayEmpty,
    isStrNotBlank,
  } = deps;

  if (!queryParams || isArrayEmpty(queryParams.backlinkBlocks)) {
    return [];
  }

  const siblingBlockArray =
    (await sql(generateGetBacklinkSiblingBlockArraySql(queryParams))) || [];
  if (isArrayEmpty(siblingBlockArray)) {
    return [];
  }

  await enrichSiblingListItemBlocks(siblingBlockArray, {
    generateGetListItemSubMarkdownArraySql,
    getBlockKramdown,
    getBlockKramdowns,
    sql,
    isStrNotBlank,
  });

  const parentSiblingMap = new Map();
  for (const siblingBlock of siblingBlockArray) {
    if (!siblingBlock?.parent_id) {
      continue;
    }

    let siblingList = parentSiblingMap.get(siblingBlock.parent_id);
    if (!siblingList) {
      siblingList = [];
      parentSiblingMap.set(siblingBlock.parent_id, siblingList);
    }
    siblingList.push(siblingBlock);
  }

  const resolvedDocOrdersByRootId = docOrdersPromise
    ? await docOrdersPromise
    : docOrdersByRootId;

  // 优先利用已预取的文档精确块序排序，仅对无法覆盖的父块回退调用 getChildBlocks
  const candidateParentIds = [];
  const docSortedParentIds = new Set();
  for (const [parentId, siblingList] of parentSiblingMap.entries()) {
    if (siblingList.length <= 1) {
      continue;
    }
    const rootId = siblingList[0]?.root_id;
    const docOrderMap = rootId ? resolvedDocOrdersByRootId?.get?.(rootId) : null;
    if (hasCompleteSiblingOrder(siblingList, docOrderMap)) {
      siblingList.sort((a, b) => docOrderMap.get(a.id) - docOrderMap.get(b.id));
      docSortedParentIds.add(parentId);
      continue;
    }
    candidateParentIds.push(parentId);
  }

  const siblingOrderMapByParentId = candidateParentIds.length > 0
    ? await getSiblingOrderMapByParentId(candidateParentIds, { getChildBlocks })
    : new Map();
  for (const [parentId, siblingList] of parentSiblingMap.entries()) {
    if (docSortedParentIds.has(parentId)) {
      continue;
    }
    sortBlocksByParentSiblingOrder(parentId, siblingList, siblingOrderMapByParentId);
  }

  const backlinkSiblingBlockGroupArray = [];
  for (const backlinkBlock of queryParams.backlinkBlocks) {
    const siblingParentId = getSiblingParentId(backlinkBlock);
    const siblingCurrentBlockId = getSiblingCurrentBlockId(backlinkBlock);
    const siblingList = parentSiblingMap.get(siblingParentId);
    if (isArrayEmpty(siblingList) || siblingList.length <= 1) {
      continue;
    }

    const currentIndex = siblingList.findIndex((item) => item.id === siblingCurrentBlockId);
    if (currentIndex < 0) {
      continue;
    }

    const currentSiblingBlock = siblingList[currentIndex] || null;
    const previousSiblingBlock = siblingList[currentIndex - 1] || null;
    const nextSiblingBlock = siblingList[currentIndex + 1] || null;
    const { beforeSiblingBlocks, afterSiblingBlocks } = buildExpandedSiblingBlocks(
      siblingList,
      currentIndex,
    );
    const expandedSiblingBlocks = [...beforeSiblingBlocks, ...afterSiblingBlocks];
    if (
      !previousSiblingBlock &&
      !nextSiblingBlock &&
      beforeSiblingBlocks.length <= 0 &&
      afterSiblingBlocks.length <= 0
    ) {
      continue;
    }

    backlinkSiblingBlockGroupArray.push({
      backlinkBlockId: backlinkBlock.id,
      currentSiblingBlock,
      previousSiblingBlock,
      nextSiblingBlock,
      beforeSiblingBlocks,
      afterSiblingBlocks,
      expandedSiblingBlocks,
    });
  }

  return backlinkSiblingBlockGroupArray;
}
