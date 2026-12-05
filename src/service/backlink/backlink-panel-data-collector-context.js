import {
  appendMarkdownSegment,
  trackRelatedDefBlockIdWithoutDuplicates,
} from "./backlink-panel-data-collector-helpers.js";

function buildSiblingMarkdown(siblingBlock = {}) {
  const safeSiblingBlock = siblingBlock || {};
  if (safeSiblingBlock.type === "i") {
    return [
      safeSiblingBlock.markdown || "",
      safeSiblingBlock.subMarkdown || "",
      safeSiblingBlock.parentInAttrConcat || "",
      safeSiblingBlock.subInAttrConcat || "",
      safeSiblingBlock.name || "",
      safeSiblingBlock.alias || "",
      safeSiblingBlock.memo || "",
    ].join("");
  }

  return [
    safeSiblingBlock.markdown || "",
    safeSiblingBlock.name || "",
    safeSiblingBlock.alias || "",
    safeSiblingBlock.memo || "",
  ].join("");
}

function appendSiblingBlockContext({
  siblingBlock,
  backlinkBlockNode,
  relatedDefBlockIdSet,
  getRefBlockId,
  updateDynamicAnchorMap,
  updateStaticAnchorMap,
  updateMaxValueMap,
  updateMapCount,
  context,
}) {
  const markdown = buildSiblingMarkdown(siblingBlock);
  if (!markdown) {
    return "";
  }

  const siblingDefBlockIdArray = getRefBlockId(markdown);
  for (const siblingDefBlockId of siblingDefBlockIdArray) {
    trackRelatedDefBlockIdWithoutDuplicates({
      backlinkBlockNode,
      relatedDefBlockId: siblingDefBlockId,
      curDocDefBlockIdArray: context.curDocDefBlockIdArray,
      relatedDefBlockIdSet,
      created: backlinkBlockNode.block.created,
      updated: backlinkBlockNode.block.updated,
      relatedDefBlockCountMap: context.relatedDefBlockCountMap,
      backlinkBlockCreatedMap: context.backlinkBlockCreatedMap,
      backlinkBlockUpdatedMap: context.backlinkBlockUpdatedMap,
      updateMaxValueMap,
      updateMapCount,
    });
  }

  updateDynamicAnchorMap(context.relatedDefBlockDynamicAnchorMap, markdown);
  updateStaticAnchorMap(context.relatedDefBlockStaticAnchorMap, markdown);
  return markdown;
}

function appendExpandedSiblingContext({
  siblingBlocks = [],
  backlinkBlockNode,
  relatedDefBlockIdSet,
  getRefBlockId,
  updateDynamicAnchorMap,
  updateStaticAnchorMap,
  updateMaxValueMap,
  updateMapCount,
  context,
}) {
  let expandedMarkdown = "";
  let expandedRenderMarkdown = "";

  for (const siblingBlock of siblingBlocks) {
    const markdown = appendSiblingBlockContext({
      siblingBlock,
      backlinkBlockNode,
      relatedDefBlockIdSet,
      getRefBlockId,
      updateDynamicAnchorMap,
      updateStaticAnchorMap,
      updateMaxValueMap,
      updateMapCount,
      context,
    });
    expandedMarkdown = appendMarkdownSegment(expandedMarkdown, markdown);

    const renderMarkdown =
      siblingBlock?.renderMarkdown || siblingBlock?.markdown || markdown;
    expandedRenderMarkdown = appendMarkdownSegment(
      expandedRenderMarkdown,
      renderMarkdown,
    );
  }

  return { expandedMarkdown, expandedRenderMarkdown };
}

function applyExpandedSiblingContextToNode({
  backlinkBlockNode,
  siblingBlocks = [],
  markdownField,
  renderMarkdownField,
  relatedDefBlockIdSet,
  getRefBlockId,
  updateDynamicAnchorMap,
  updateStaticAnchorMap,
  updateMaxValueMap,
  updateMapCount,
  context,
}) {
  const expandedSiblingContext = appendExpandedSiblingContext({
    siblingBlocks,
    backlinkBlockNode,
    relatedDefBlockIdSet,
    getRefBlockId,
    updateDynamicAnchorMap,
    updateStaticAnchorMap,
    updateMaxValueMap,
    updateMapCount,
    context,
  });
  backlinkBlockNode[markdownField] = appendMarkdownSegment(
    backlinkBlockNode[markdownField],
    expandedSiblingContext.expandedMarkdown,
  );
  backlinkBlockNode[renderMarkdownField] = appendMarkdownSegment(
    backlinkBlockNode[renderMarkdownField],
    expandedSiblingContext.expandedRenderMarkdown,
  );
}

export function collectSiblingBlocks({
  backlinkSiblingBlockGroupArray = [],
  getRefBlockId,
  updateDynamicAnchorMap,
  updateStaticAnchorMap,
  updateMaxValueMap,
  updateMapCount,
  context,
}) {
  const relatedDefBlockIdSet = new Set(context.relatedDefBlockCountMap.keys());

  for (const siblingGroup of backlinkSiblingBlockGroupArray) {
    const backlinkBlockNode = context.backlinkBlockMap[siblingGroup.backlinkBlockId];
    if (!backlinkBlockNode) {
      continue;
    }

    backlinkBlockNode.selfRenderMarkdown =
      siblingGroup.currentSiblingBlock?.renderMarkdown ||
      backlinkBlockNode.selfRenderMarkdown ||
      backlinkBlockNode.block?.markdown ||
      backlinkBlockNode.block?.content ||
      "";

    backlinkBlockNode.previousSiblingMarkdown = appendMarkdownSegment(
      backlinkBlockNode.previousSiblingMarkdown,
      appendSiblingBlockContext({
        siblingBlock: siblingGroup.previousSiblingBlock,
        backlinkBlockNode,
        relatedDefBlockIdSet,
        getRefBlockId,
        updateDynamicAnchorMap,
        updateStaticAnchorMap,
        updateMaxValueMap,
        updateMapCount,
        context,
      }),
    );
    backlinkBlockNode.previousSiblingRenderMarkdown =
      siblingGroup.previousSiblingBlock?.renderMarkdown || "";
    backlinkBlockNode.previousSiblingBlockId =
      siblingGroup.previousSiblingBlock?.id || "";
    backlinkBlockNode.nextSiblingMarkdown = appendMarkdownSegment(
      backlinkBlockNode.nextSiblingMarkdown,
      appendSiblingBlockContext({
        siblingBlock: siblingGroup.nextSiblingBlock,
        backlinkBlockNode,
        relatedDefBlockIdSet,
        getRefBlockId,
        updateDynamicAnchorMap,
        updateStaticAnchorMap,
        updateMaxValueMap,
        updateMapCount,
        context,
      }),
    );
    backlinkBlockNode.nextSiblingRenderMarkdown =
      siblingGroup.nextSiblingBlock?.renderMarkdown || "";
    backlinkBlockNode.nextSiblingBlockId =
      siblingGroup.nextSiblingBlock?.id || "";
    const beforeSiblingBlocks = siblingGroup.beforeSiblingBlocks || [];
    const afterSiblingBlocks = siblingGroup.afterSiblingBlocks || [];
    const expandedSiblingBlocks = siblingGroup.expandedSiblingBlocks || [];

    applyExpandedSiblingContextToNode({
      backlinkBlockNode,
      siblingBlocks: beforeSiblingBlocks,
      markdownField: "beforeExpandedMarkdown",
      renderMarkdownField: "beforeExpandedRenderMarkdown",
      relatedDefBlockIdSet,
      getRefBlockId,
      updateDynamicAnchorMap,
      updateStaticAnchorMap,
      updateMaxValueMap,
      updateMapCount,
      context,
    });
    backlinkBlockNode.beforeExpandedBlockIdArray = beforeSiblingBlocks
      .map((block) => block?.id)
      .filter(Boolean);
    applyExpandedSiblingContextToNode({
      backlinkBlockNode,
      siblingBlocks: afterSiblingBlocks,
      markdownField: "afterExpandedMarkdown",
      renderMarkdownField: "afterExpandedRenderMarkdown",
      relatedDefBlockIdSet,
      getRefBlockId,
      updateDynamicAnchorMap,
      updateStaticAnchorMap,
      updateMaxValueMap,
      updateMapCount,
      context,
    });
    backlinkBlockNode.afterExpandedBlockIdArray = afterSiblingBlocks
      .map((block) => block?.id)
      .filter(Boolean);

    // 若 expandedSiblingBlocks 即为 before + after 的合集，直接拼接已计算结果，避免 2x 重复正则扫描
    const isCombinedBeforeAfter =
      (beforeSiblingBlocks.length > 0 || afterSiblingBlocks.length > 0) &&
      expandedSiblingBlocks.length === beforeSiblingBlocks.length + afterSiblingBlocks.length &&
      expandedSiblingBlocks.every((block, idx) =>
        idx < beforeSiblingBlocks.length
          ? block === beforeSiblingBlocks[idx]
          : block === afterSiblingBlocks[idx - beforeSiblingBlocks.length],
      );
    if (isCombinedBeforeAfter) {
      const combinedExpandedMarkdown = appendMarkdownSegment(
        backlinkBlockNode.beforeExpandedMarkdown,
        backlinkBlockNode.afterExpandedMarkdown,
      );
      const combinedExpandedRenderMarkdown = appendMarkdownSegment(
        backlinkBlockNode.beforeExpandedRenderMarkdown,
        backlinkBlockNode.afterExpandedRenderMarkdown,
      );
      backlinkBlockNode.expandedMarkdown = appendMarkdownSegment(
        backlinkBlockNode.expandedMarkdown,
        combinedExpandedMarkdown,
      );
      backlinkBlockNode.expandedRenderMarkdown = appendMarkdownSegment(
        backlinkBlockNode.expandedRenderMarkdown,
        combinedExpandedRenderMarkdown,
      );
    } else {
      applyExpandedSiblingContextToNode({
        backlinkBlockNode,
        siblingBlocks: expandedSiblingBlocks,
        markdownField: "expandedMarkdown",
        renderMarkdownField: "expandedRenderMarkdown",
        relatedDefBlockIdSet,
        getRefBlockId,
        updateDynamicAnchorMap,
        updateStaticAnchorMap,
        updateMaxValueMap,
        updateMapCount,
        context,
      });
    }
  }
}
