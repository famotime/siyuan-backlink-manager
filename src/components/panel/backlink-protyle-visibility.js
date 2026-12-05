import {
  getBacklinkSourceWindowByLevel,
  getBacklinkSourceWindowBodyRange,
  getBacklinkSourceWindowOrderedVisibleBlockIds,
} from "../../service/backlink/backlink-source-window.js";
import { getProtyleWysiwygElement } from "./backlink-protyle-dom.js";

function getSourceWindowWindowBlockIds(sourceWindow = null) {
  return getBacklinkSourceWindowBodyRange(sourceWindow)?.windowBlockIds || [];
}

function buildBlockElementMap(blockElementArray = []) {
  const blockElementMap = new Map();
  for (const blockElement of blockElementArray) {
    const blockId = blockElement?.getAttribute?.("data-node-id");
    if (blockId) {
      blockElementMap.set(blockId, blockElement);
    }
  }
  return blockElementMap;
}

function collectVisibleBlockIdsWithAncestors(
  visibleBlockIdSet,
  blockElementMap,
  protyleWysiwygElement,
) {
  if (!protyleWysiwygElement || !(visibleBlockIdSet instanceof Set)) {
    return visibleBlockIdSet;
  }

  const expandedVisibleBlockIdSet = new Set(visibleBlockIdSet);
  for (const blockId of visibleBlockIdSet) {
    let currentElement = blockElementMap.get(blockId)?.parentElement;
    while (currentElement && currentElement !== protyleWysiwygElement) {
      const currentBlockId = currentElement?.getAttribute?.("data-node-id");
      if (currentBlockId) {
        expandedVisibleBlockIdSet.add(currentBlockId);
      }
      currentElement = currentElement.parentElement;
    }
  }

  return expandedVisibleBlockIdSet;
}

function collectVisibleBlockIdsFromExpandedListShells(
  sourceWindow = null,
  blockElementMap,
) {
  const visibleBlockIds = getBacklinkSourceWindowOrderedVisibleBlockIds(sourceWindow);
  const windowBlockIdSet = new Set(
    getSourceWindowWindowBlockIds(sourceWindow),
  );
  if (visibleBlockIds.length <= 0 || windowBlockIdSet.size <= 0) {
    return new Set();
  }

  const expandedVisibleBlockIdSet = new Set();
  for (const blockId of visibleBlockIds) {
    const blockElement = blockElementMap.get(blockId);
    const blockType = blockElement?.getAttribute?.("data-type");
    if (
      !blockElement ||
      (blockType !== "NodeListItem" && blockType !== "NodeList") ||
      blockElement?.getAttribute?.("fold") === "1"
    ) {
      continue;
    }

    const descendantBlockElements =
      blockElement.querySelectorAll?.("[data-node-id]") || [];
    for (const descendantBlockElement of descendantBlockElements) {
      const descendantBlockId =
        descendantBlockElement?.getAttribute?.("data-node-id");
      if (!descendantBlockId) {
        continue;
      }
      if (windowBlockIdSet.has(descendantBlockId)) {
        expandedVisibleBlockIdSet.add(descendantBlockId);
      }
    }
  }

  return expandedVisibleBlockIdSet;
}

function unfoldVisibleListItemAncestors(
  visibleBlockIdSet,
  blockElementMap,
  protyleWysiwygElement,
) {
  if (!protyleWysiwygElement || !(visibleBlockIdSet instanceof Set)) {
    return;
  }

  let didUnfold = false;
  const unfoldListItemElement = (element) => {
    if (element?.getAttribute?.("data-type") !== "NodeListItem") {
      return;
    }
    if (element?.getAttribute?.("fold") === "1") {
      element.removeAttribute?.("fold");
      didUnfold = true;
    }
  };

  for (const blockId of visibleBlockIdSet) {
    let currentElement = blockElementMap.get(blockId);
    while (currentElement && currentElement !== protyleWysiwygElement) {
      unfoldListItemElement(currentElement);
      currentElement = currentElement.parentElement;
    }
  }
  return didUnfold;
}

export function hideBlocksOutsideBacklinkSourceWindow(
  backlinkData,
  protyleContentElement,
  contextVisibilityLevel = "core",
) {
  const sourceWindow = getBacklinkSourceWindowByLevel(
    backlinkData,
    contextVisibilityLevel,
  );
  const windowBlockIds = getSourceWindowWindowBlockIds(sourceWindow);
  if (!Array.isArray(windowBlockIds) || windowBlockIds.length <= 0) {
    return;
  }

  const protyleWysiwygElement = getProtyleWysiwygElement(protyleContentElement);
  if (!protyleWysiwygElement) {
    return;
  }

  let blockElementArray = protyleWysiwygElement.querySelectorAll("[data-node-id]");
  let blockElementMap = buildBlockElementMap(blockElementArray);
  const seedVisibleBlockIdSet = collectVisibleBlockIdsWithAncestors(
    new Set(windowBlockIds),
    blockElementMap,
    protyleWysiwygElement,
  );
  // 仅在确实展开了折叠容器时才重新采集 DOM 快照，兼顾动态子块显现与零额外扫描开销
  if (
    unfoldVisibleListItemAncestors(
      seedVisibleBlockIdSet,
      blockElementMap,
      protyleWysiwygElement,
    )
  ) {
    blockElementArray = protyleWysiwygElement.querySelectorAll("[data-node-id]");
    blockElementMap = buildBlockElementMap(blockElementArray);
  }
  const visibleBlockIdSet = collectVisibleBlockIdsWithAncestors(
    new Set([
      ...seedVisibleBlockIdSet,
      ...collectVisibleBlockIdsFromExpandedListShells(
        sourceWindow,
        blockElementMap,
      ),
    ]),
    blockElementMap,
    protyleWysiwygElement,
  );
  if (
    unfoldVisibleListItemAncestors(
      visibleBlockIdSet,
      blockElementMap,
      protyleWysiwygElement,
    )
  ) {
    blockElementArray = protyleWysiwygElement.querySelectorAll("[data-node-id]");
  }
  for (const blockElement of blockElementArray) {
    const blockId = blockElement?.getAttribute?.("data-node-id");
    if (!blockId) {
      continue;
    }

    if (visibleBlockIdSet.has(blockId)) {
      blockElement.classList?.remove?.("fn__none");
      continue;
    }
    blockElement.classList?.add?.("fn__none");
  }
}
