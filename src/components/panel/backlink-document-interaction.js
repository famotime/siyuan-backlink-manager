import {
  BACKLINK_CONTEXT_VISIBILITY_LEVELS as BACKLINK_CONTEXT_VISIBILITY_LEVEL_ORDER,
} from "../../service/backlink/backlink-context-rules.js";
import {
  getBacklinkSourceWindowBodyRange,
  getBacklinkSourceWindowByLevel,
  getBacklinkSourceWindowIdentity,
} from "../../service/backlink/backlink-source-window.js";

export const BACKLINK_DOCUMENT_RENDER_CONFIG = {
  background: false,
  title: false,
  gutter: true,
  scroll: false,
  breadcrumb: false,
};


/**
 * @param {any} [options]
 */
export function getBacklinkDocumentClickAction({
  targetRole = "other",
} = {}) {
  if (targetRole === "toggle") {
    return "toggle-fold";
  }

  if (targetRole === "title") {
    return "open-block";
  }

  return "noop";
}

export function getBacklinkDocumentOpenArea({
  trigger = "click",
  ctrlKey = false,
  targetRole = "other",
} = {}) {
  if (targetRole !== "title") {
    return null;
  }

  if (trigger === "click" && ctrlKey) {
    return "focus";
  }

  if (trigger === "click") {
    return "main";
  }

  if (trigger === "contextmenu") {
    return "right";
  }

  return null;
}

export function shouldHandleBacklinkDocumentClick({
  targetRole = "other",
} = {}) {
  return targetRole !== "toggle" && targetRole !== "delete" && targetRole !== "ingest";
}

/**
 * @param {any} [sourceWindow]
 */
function getBacklinkSourceWindowRenderMode(
  sourceWindow = null,
) {
  if (sourceWindow?.renderMode) {
    return sourceWindow.renderMode;
  }

  return "scroll";
}

/**
 * @param {any} [options]
 */
export function buildBacklinkDocumentRenderOptions({
  documentId,
  activeBacklink,
  contextVisibilityLevel = "core",
  showFullDocument = false,
} = {}) {
  const normalizedVisibilityLevel =
    BACKLINK_CONTEXT_VISIBILITY_LEVEL_ORDER.includes(contextVisibilityLevel)
      ? contextVisibilityLevel
      : "core";
  const useFullDocument =
    showFullDocument || normalizedVisibilityLevel === "full";
  /** @type {any} */
  const options = {
    blockId: documentId,
    render: { ...BACKLINK_DOCUMENT_RENDER_CONFIG },
  };

  if (useFullDocument) {
    options.action = ["cb-get-all"];
  }

  const sourceWindow = getBacklinkSourceWindowByLevel(
    activeBacklink,
    normalizedVisibilityLevel,
  );
  const sourceWindowRenderMode = getBacklinkSourceWindowRenderMode(
    sourceWindow,
  );
  if (!useFullDocument && normalizedVisibilityLevel === "core" && sourceWindow) {
    /** @type {any} */
    const sourceWindowIdentity = getBacklinkSourceWindowIdentity(sourceWindow) || {};
    if (sourceWindowRenderMode === "document") {
      return options;
    }

    const shouldRenderListItemSourceWindow =
      sourceWindowIdentity.anchorBlockId &&
      sourceWindowIdentity.focusBlockId &&
      sourceWindowIdentity.anchorBlockId !== sourceWindowIdentity.focusBlockId;
    const bodyRange = getBacklinkSourceWindowBodyRange(sourceWindow);
    if (shouldRenderListItemSourceWindow) {
      options.scrollAttr = {
        rootId: sourceWindowIdentity.rootId || documentId,
        startId: bodyRange?.startBlockId || "",
        endId: bodyRange?.endBlockId || "",
        scrollTop: 0,
        focusId: sourceWindowIdentity.focusBlockId || activeBacklink.backlinkBlock?.id,
        zoomInId:
          sourceWindowIdentity.zoomInBlockId ||
          sourceWindowIdentity.anchorBlockId ||
          sourceWindowIdentity.focusBlockId ||
          activeBacklink.backlinkBlock?.id,
      };
      return options;
    }

    options.blockId =
      sourceWindowIdentity.anchorBlockId ||
      sourceWindowIdentity.focusBlockId ||
      activeBacklink?.backlinkBlock?.id ||
      documentId;
    return options;
  }
  if (!useFullDocument && sourceWindow && sourceWindowRenderMode === "document") {
    return options;
  }
  if (!useFullDocument && sourceWindow) {
    /** @type {any} */
    const sourceWindowIdentity = getBacklinkSourceWindowIdentity(sourceWindow) || {};
    const bodyRange = getBacklinkSourceWindowBodyRange(sourceWindow);
    /** @type {any} */
    const scrollAttr = {
      rootId: sourceWindowIdentity.rootId || documentId,
      startId: bodyRange?.startBlockId || "",
      endId: bodyRange?.endBlockId || "",
      scrollTop: 0,
      focusId: sourceWindowIdentity.focusBlockId || activeBacklink.backlinkBlock?.id,
    };
    if (normalizedVisibilityLevel !== "nearby") {
      scrollAttr.zoomInId =
        sourceWindowIdentity.zoomInBlockId ||
        sourceWindowIdentity.anchorBlockId ||
        sourceWindowIdentity.focusBlockId ||
        activeBacklink.backlinkBlock?.id;
    }
    options.scrollAttr = scrollAttr;
    return options;
  }

  if (!useFullDocument && activeBacklink) {
    options.backlinkData = [activeBacklink];
  }

  return options;
}

export function getBacklinkDocumentTargetRole(target) {
  if (
    !target ||
    typeof target.closest !== "function" ||
    !target.classList ||
    typeof target.classList.contains !== "function"
  ) {
    return "other";
  }

  if (
    target.closest(".b3-list-item__toggle") ||
    target.classList.contains("b3-list-item__arrow")
  ) {
    return "toggle";
  }

  if (target.closest(".backlink-action-delete")) {
    return "delete";
  }

  if (target.closest(".backlink-action-ingest") || target.closest('[data-action="ingest"]')) {
    return "ingest";
  }

  if (target.closest(".b3-list-item__text")) {
    return "title";
  }

  return "other";
}
