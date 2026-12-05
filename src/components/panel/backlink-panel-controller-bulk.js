import {
  cycleBacklinkContextLevel,
  normalizeBacklinkContextLevel,
} from "./backlink-panel-header.js";
import {
  getBacklinkDocumentRenderState,
  markBacklinkDocumentVisibilityLevel,
} from "./backlink-document-view-state.js";

/** @param {any} [options] */
export function createBacklinkPanelBulkActions({
  state,
  expandBacklinkDocument,
  collapseBacklinkDocument,
  expandAllListItemNode,
  collapseAllListItemNode,
  syHasChildListNode,
  markBacklinkDocumentVisibilityLevel:
    markBacklinkDocumentVisibilityLevelDep = markBacklinkDocumentVisibilityLevel,
  refreshBacklinkDocumentGroupById = () => {},
  getBacklinkDocumentRenderState:
    getBacklinkDocumentRenderStateDep = getBacklinkDocumentRenderState,
  cycleBacklinkContextLevel: cycleBacklinkContextLevelDep =
    cycleBacklinkContextLevel,
} = {}) {
  function resetDocumentPreviewExpansionState(documentGroup = null) {
    const backlinkBlockId = String(
      documentGroup?.activeBacklink?.backlinkBlock?.id || "",
    ).trim();
    if (!backlinkBlockId) {
      return;
    }

    state.backlinkProtyleItemFoldMap?.delete?.(backlinkBlockId);
    state.backlinkProtyleHeadingExpandMap?.delete?.(backlinkBlockId);
  }

  function setAllBacklinkDocumentContextVisibilityLevel(level = "core") {
    const normalizedLevel = normalizeBacklinkContextLevel(level);

    const documentGroups =
      Array.isArray(state.backlinkDocumentGroupArray) &&
      state.backlinkDocumentGroupArray.length > 0
        ? [...state.backlinkDocumentGroupArray]
        : (state.backlinkFilterPanelRenderData?.backlinkDocumentArray || []).map(
            (doc) => ({ documentId: doc?.id, activeBacklink: null }),
          );

    const currentGlobalLevel = state.backlinkDocumentViewState?.globalContextVisibilityLevel;
    if (currentGlobalLevel === normalizedLevel) {
      const allAlreadyAtLevel = documentGroups.every((group) => {
        const docId = group?.documentId;
        if (!docId) {
          return true;
        }
        const currentDocLevel = getBacklinkDocumentRenderStateDep(
          state.backlinkDocumentViewState,
          docId,
        ).contextVisibilityLevel;
        return currentDocLevel === normalizedLevel;
      });
      if (allAlreadyAtLevel) {
        return;
      }
    }

    state.backlinkDocumentViewState.globalContextVisibilityLevel = normalizedLevel;
    if ("backlinkGlobalContextVisibilityLevel" in state) {
      state.backlinkGlobalContextVisibilityLevel = normalizedLevel;
    }

    for (const documentGroup of documentGroups) {
      const documentId = documentGroup?.documentId;
      if (!documentId) {
        continue;
      }

      resetDocumentPreviewExpansionState(documentGroup);
      markBacklinkDocumentVisibilityLevelDep(
        state.backlinkDocumentViewState,
        documentId,
        normalizedLevel,
        { preserveFoldState: true },
      );
      // 折叠缓存已清空，本次重渲染不回捕旧预览状态（显式入参替代一次性闩锁）
      refreshBacklinkDocumentGroupById(documentId, {
        skipPreviousPreviewStateCapture: true,
      });
    }
  }

  function stepAllBacklinkDocumentContextVisibilityLevel(direction = "next") {
    const currentLevel = getBacklinkDocumentRenderStateDep(
      state.backlinkDocumentViewState,
      "",
    ).contextVisibilityLevel;
    const nextLevel = cycleBacklinkContextLevelDep(currentLevel, direction);
    setAllBacklinkDocumentContextVisibilityLevel(nextLevel);
    return nextLevel;
  }

  function expandAllBacklinkDocument() {
    const documentLiElementArray = state.backlinkULElement?.querySelectorAll(
      ".list-item__document-name",
    );
    for (const documentLiElement of documentLiElementArray || []) {
      expandBacklinkDocument(documentLiElement);
    }
  }

  function expandAllBacklinkListItemNode() {
    const backlinkProtyleElementArray =
      state.backlinkULElement?.querySelectorAll("div.protyle");
    for (const backlinkProtyle of backlinkProtyleElementArray || []) {
      expandAllListItemNode(backlinkProtyle);
    }
  }

  function collapseAllBacklinkDocument() {
    const documentLiElementArray = state.backlinkULElement?.querySelectorAll(
      ".list-item__document-name",
    );
    for (const documentLiElement of documentLiElementArray || []) {
      collapseBacklinkDocument(documentLiElement);
    }
  }

  function collapseAllBacklinkListItemNode() {
    const backlinkProtyleElementArray =
      state.backlinkULElement?.querySelectorAll("div.protyle");
    for (const backlinkProtyle of backlinkProtyleElementArray || []) {
      collapseAllListItemNode(backlinkProtyle, { syHasChildListNode });
    }
  }

  return {
    setAllBacklinkDocumentContextVisibilityLevel,
    stepAllBacklinkDocumentContextVisibilityLevel,
    expandAllBacklinkDocument,
    expandAllBacklinkListItemNode,
    collapseAllBacklinkDocument,
    collapseAllBacklinkListItemNode,
  };
}
