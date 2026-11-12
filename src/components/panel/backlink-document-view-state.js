import {
  BACKLINK_CONTEXT_VISIBILITY_LEVELS as BACKLINK_DOCUMENT_VISIBILITY_LEVELS,
} from "../../service/backlink/backlink-context-rules.js";


function normalizeBacklinkDocumentVisibilityLevel(level) {
  if (BACKLINK_DOCUMENT_VISIBILITY_LEVELS.includes(level)) {
    return level;
  }
  return "core";
}

export function createBacklinkDocumentViewState() {
  return {
    globalContextVisibilityLevel: "core",
    documentFoldMap: new Map(),
    documentVisibilityLevelMap: new Map(),
    documentActiveIndexMap: new Map(),
  };
}

export function markBacklinkDocumentFoldState(
  documentFoldMap,
  documentId,
  isFolded,
) {
  if (!documentId) {
    return;
  }

  if (isFolded) {
    documentFoldMap.set(documentId, true);
    return;
  }

  documentFoldMap.delete(documentId);
}

export function markBacklinkDocumentExpanded(documentFoldMap, documentId) {
  if (!documentId) {
    return;
  }

  documentFoldMap.delete(documentId);
}

export function markBacklinkDocumentFullView(state, documentId) {
  markBacklinkDocumentVisibilityLevel(state, documentId, "full");
}

export function markBacklinkDocumentVisibilityLevel(
  state,
  documentId,
  level,
  { preserveFoldState = false } = {},
) {
  if (!state || !documentId) {
    return;
  }

  const normalizedLevel = normalizeBacklinkDocumentVisibilityLevel(level);
  state.documentVisibilityLevelMap.set(documentId, normalizedLevel);
  if (!preserveFoldState) {
    markBacklinkDocumentExpanded(state.documentFoldMap, documentId);
  }
}

export function cycleBacklinkDocumentVisibilityLevel(
  state,
  documentId,
  direction = "next",
) {
  if (!state || !documentId) {
    return "core";
  }

  const currentLevel = normalizeBacklinkDocumentVisibilityLevel(
    state.documentVisibilityLevelMap?.get(documentId),
  );
  const currentIndex = BACKLINK_DOCUMENT_VISIBILITY_LEVELS.indexOf(currentLevel);
  const lastIndex = BACKLINK_DOCUMENT_VISIBILITY_LEVELS.length - 1;
  const nextIndex =
    direction === "previous"
      ? currentIndex <= 0
        ? lastIndex
        : currentIndex - 1
      : currentIndex >= lastIndex
      ? 0
      : currentIndex + 1;
  const nextLevel = BACKLINK_DOCUMENT_VISIBILITY_LEVELS[nextIndex];
  markBacklinkDocumentVisibilityLevel(state, documentId, nextLevel);
  return nextLevel;
}

export function getBacklinkDocumentRenderState(state, documentId) {
  const contextVisibilityLevel = normalizeBacklinkDocumentVisibilityLevel(
    state?.documentVisibilityLevelMap?.get(documentId) ??
      state?.globalContextVisibilityLevel,
  );
  // showFullDocument 是 contextVisibilityLevel 的派生值（level === "full"），
  // 不再维护独立的 documentShowFullMap 双真相源
  return {
    isFolded: state?.documentFoldMap?.get(documentId) === true,
    contextVisibilityLevel,
    showFullDocument: contextVisibilityLevel === "full",
    activeIndex: state?.documentActiveIndexMap?.get(documentId) ?? 0,
  };
}
