import {
  BACKLINK_CONTEXT_LEVEL_ORDER,
  getBacklinkContextLevelLabel,
  getBacklinkContextLevelTooltip,
} from "./backlink-panel-header.js";
import { renderIcon } from "../../utils/svg-icon.ts";
import { buildBacklinkProgressTooltip } from "../../utils/tooltip.ts";
import { getBlockTypeIconHref } from "../../utils/icon-util.ts";
import {
  buildBacklinkBreadcrumbItems,
  buildBacklinkBreadcrumbItemsHtml,
} from "./backlink-breadcrumb.js";
function escapeHtmlAttr(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeHtmlText(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * @param {any} [targetBlock]
 * @param {any} [i18n]
 */
export function buildBacklinkTargetBlockItemHtml(targetBlock = {}, i18n = {}) {
  const blockId = String(targetBlock?.id || "").trim();
  const rootId = String(targetBlock?.rootId || targetBlock?.root_id || "").trim();
  const blockType = String(targetBlock?.type || "p").trim();
  const blockSubType = String(targetBlock?.subType || targetBlock?.subtype || "").trim();
  const rawContent = String(targetBlock?.content || "").trim();
  const isDocument = blockType === "d";
  const displayContent =
    rawContent ||
    (isDocument ? i18n?.docTitleFallback || "文档标题" : i18n?.refBlockFallback || "被引用的块");
  const iconHref = getBlockTypeIconHref?.(blockType, blockSubType) || "#iconFile";
  const tooltipText = `${displayContent}${i18n?.clickToLocate || "（点击跳转定位）"}`;
  const escapedTooltip = escapeHtmlAttr(tooltipText);

  return `<div class="backlink-target-card b3-tooltips b3-tooltips__s" data-target-block-id="${escapeHtmlAttr(blockId)}" data-target-root-id="${escapeHtmlAttr(rootId)}" data-target-type="${escapeHtmlAttr(blockType)}" aria-label="${escapedTooltip}"><svg class="b3-list-item__graphic backlink-target-card__icon" style="fill:none!important;"><use xlink:href="${iconHref}"></use></svg><span class="backlink-target-card__text">${escapeHtmlText(displayContent)}</span></div>`;
}

/**
 * @param {any} [targetBlocks]
 * @param {boolean} [showReferencedTargetBlock]
 * @param {any} [i18n]
 */
export function buildBacklinkTargetSectionHtml(
  targetBlocks = [],
  showReferencedTargetBlock = false,
  i18n = {},
) {
  if (!showReferencedTargetBlock) {
    return "";
  }

  const items =
    Array.isArray(targetBlocks) && targetBlocks.length > 0
      ? targetBlocks
      : [{ id: "", type: "d", subType: "", content: i18n?.docTitleFallback || "文档标题" }];

  const itemsHtml = items
    .map((block) => buildBacklinkTargetBlockItemHtml(block, i18n))
    .join("");

  return `<div class="backlink-target-section"><div class="backlink-target-connector"><svg class="bl-icon backlink-target-arrow" width="14" height="14" style="fill:none!important;" aria-hidden="true"><use xlink:href="#iconBlChevronDown"></use></svg></div><div class="backlink-target-card-group">${itemsHtml}</div></div>`;
}

export function updateBacklinkTargetSection(
  documentLiElement,
  targetBlocks = [],
  showReferencedTargetBlock = false,
  onTargetBlockClick = null,
  i18n = {},
) {
  if (!documentLiElement) {
    return;
  }

  const targetSectionContainer =
    documentLiElement.nextElementSibling?.querySelector?.(
      ".backlink-target-section-container",
    ) ||
    documentLiElement.querySelector?.(".backlink-target-section-container");

  if (!targetSectionContainer) {
    return;
  }

  targetSectionContainer.innerHTML = buildBacklinkTargetSectionHtml(
    targetBlocks,
    showReferencedTargetBlock,
    i18n,
  );

  // 回调与显示配置一律经显式入参传递，不再挂 DOM expando 双真相源
  const clickHandler = onTargetBlockClick;
  if (clickHandler) {
    const targetCards = targetSectionContainer.querySelectorAll?.(
      ".backlink-target-card",
    );
    if (targetCards) {
      for (const card of targetCards) {
        const blockId = card.getAttribute?.("data-target-block-id") || "";
        const rootId = card.getAttribute?.("data-target-root-id") || "";
        const blockType = card.getAttribute?.("data-target-type") || "";

        card.addEventListener?.("click", (event) => {
          clickHandler(event, blockId, rootId, blockType);
        });

        card.addEventListener?.("contextmenu", (event) => {
          clickHandler(event, blockId, rootId, blockType);
        });
      }
    }
  }
}

/**
 * @param {any} [contextControlState]
 * @param {any} [i18n]
 */
function normalizeBacklinkContextControlState(contextControlState = {}, i18n = {}) {
  const contextVisibilityLevel =
    contextControlState.contextVisibilityLevel || "core";
  return {
    contextVisibilityLevel,
    levelLabel: getBacklinkContextLevelLabel(contextVisibilityLevel, i18n),
    budgetHint: contextControlState.budgetHint || "",
    visibleSourceSummary: contextControlState.visibleSourceSummary || "",
    isMatchHidden: contextControlState.isMatchHidden === true,
    matchSourceLabel: contextControlState.matchSourceLabel || "",
    matchSummaryText: contextControlState.matchSummaryText || "",
    matchTargetLevel: contextControlState.matchTargetLevel || "",
    previousDisabled: contextControlState.previousDisabled === true,
    nextDisabled: contextControlState.nextDisabled === true,
  };
}

function getBacklinkContextStateLevelFromTarget(target) {
  if (!target || typeof target.closest !== "function") {
    return "";
  }

  return (
    target.closest(".backlink-context-state")?.getAttribute("data-context-level") ||
    ""
  );
}


function buildBacklinkContextStateGroupHtml(contextVisibilityLevel = "core", i18n = {}) {
  return BACKLINK_CONTEXT_LEVEL_ORDER.map((level) => {
    const isActive = level === contextVisibilityLevel;
    const activeClass = isActive ? " active" : "";
    const tooltip = getBacklinkContextLevelTooltip(level, i18n);
    return `<button type="button" class="backlink-chip backlink-chip--flat backlink-context-state${activeClass} ariaLabel" data-context-level="${level}" aria-pressed="${isActive}" aria-label="${tooltip}">${getBacklinkContextLevelLabel(level, i18n)}</button>`;
  }).join("");
}

/**
 * @param {any} [contextControlState]
 * @param {any} [i18n]
 */
function buildBacklinkContextControlRowHtml(contextControlState = {}, i18n = {}) {
  const normalizedState = normalizeBacklinkContextControlState(
    contextControlState,
    i18n,
  );
  const previousDisabledAttr = normalizedState.previousDisabled ? " disabled" : "";
  const nextDisabledAttr = normalizedState.nextDisabled ? " disabled" : "";
  const matchHintTooltipTemplate = i18n?.contextMatchHintTooltip || "${x}命中，点击展开";
  const matchHintLabelTemplate = i18n?.contextMatchHintLabel || "${x}命中";
  const matchHintTooltip = normalizedState.matchSummaryText || (normalizedState.matchSourceLabel ? matchHintTooltipTemplate.replace("${x}", normalizedState.matchSourceLabel) : "");
  const matchHintText = normalizedState.matchSourceLabel ? matchHintLabelTemplate.replace("${x}", normalizedState.matchSourceLabel) : "";
  const matchHintStyle = normalizedState.isMatchHidden && normalizedState.matchSourceLabel ? "" : " display: none;";

  return `
<div class="backlink-context-control-row" data-context-level="${escapeHtmlAttr(normalizedState.levelLabel)}">
<button type="button" class="block__icon ariaLabel backlink-context-step-button previous" aria-label="${escapeHtmlAttr(i18n?.stepPrevLevelAria || "切换到上一个上下文层级")}"${previousDisabledAttr}>
${renderIcon("iconBlChevronLeft")}
</button>
<div class="backlink-context-state-group">${buildBacklinkContextStateGroupHtml(normalizedState.contextVisibilityLevel, i18n)}</div>
<button type="button" class="block__icon ariaLabel backlink-context-step-button next" aria-label="${escapeHtmlAttr(i18n?.stepNextLevelAria || "切换到下一个上下文层级")}"${nextDisabledAttr}>
${renderIcon("iconBlChevronRight")}
</button>
<span class="b3-list-item__meta ariaLabel backlink-context-match-hint" data-tooltip-encoding="none" data-target-level="${escapeHtmlAttr(normalizedState.matchTargetLevel)}" aria-label="${escapeHtmlAttr(matchHintTooltip)}" style="${matchHintStyle}">${escapeHtmlText(matchHintText)}</span>
<span class="b3-list-item__meta backlink-context-budget-hint">${escapeHtmlText(normalizedState.budgetHint)}</span>
</div>`;
}

/** @param {any} [options] */
export function buildBacklinkDocumentListItemHtml({
  documentName = "",
  progressText = "",
  breadcrumbItems = [],
  contextControlState = {},
  i18n = {},
} = {}) {
  const trimmedDocName = String(documentName || "").trim();
  const docTitleAttrs = trimmedDocName
    ? ` class="b3-list-item__text ariaLabel" data-position="parentE" data-tooltip-encoding="none" data-delay="200" aria-label="${escapeHtmlAttr(trimmedDocName)}"`
    : ` class="b3-list-item__text"`;
  const progressTooltip = buildBacklinkProgressTooltip(progressText, i18n);
  const escapedProgressTooltip = escapeHtmlAttr(progressTooltip);
  const progressAriaAttr = progressTooltip
    ? ` aria-label="${escapedProgressTooltip}"`
    : "";

  return `
<div class="backlink-document-header-row">
<div class="backlink-document-title-row">
<span style="padding-left: 4px;margin-right: 2px" class="b3-list-item__toggle b3-list-item__toggle--hl" aria-label="${escapeHtmlAttr(i18n?.toggleDocAria || "展开/折叠文档")}">
<svg class="b3-list-item__arrow b3-list-item__arrow--open" style="fill:none!important;"><use xlink:href="#iconBlChevronRight"></use></svg>
</span>
<svg class="b3-list-item__graphic" style="fill:none!important;"><use xlink:href="#iconFile"></use></svg>
<span${docTitleAttrs}>
${escapeHtmlText(documentName)}
</span>
<span class="backlink-document-action-group">
<svg class="b3-list-item__graphic ariaLabel backlink-action-button backlink-action-ingest" data-action="ingest" style="fill:none!important;" aria-label="${escapeHtmlAttr(i18n?.ingestMaterialAria || "移动光标所在块或选中内容至编辑区")}"><use xlink:href="#iconBlIngest"></use></svg>
<svg class="b3-list-item__graphic ariaLabel backlink-action-button backlink-action-delete" style="fill:none!important;" aria-label="${escapeHtmlAttr(i18n?.deleteDocAria || "删除来源文档")}"><use xlink:href="#iconBlTrash"></use></svg>
</span>
<span class="backlink-document-nav-group">
<svg class="b3-list-item__graphic counter ariaLabel backlink-nav-button previous-backlink-icon" style="fill:none!important;" aria-label="${escapeHtmlAttr(i18n?.prevBacklinkAria || "上一个反链块")}"><use xlink:href="#iconBlChevronLeft"></use></svg>
<span class="b3-list-item__meta b3-tooltips b3-tooltips__s backlink-nav-progress"${progressAriaAttr}>${escapeHtmlText(progressText)}</span>
<svg class="b3-list-item__graphic counter ariaLabel backlink-nav-button next-backlink-icon" style="fill:none!important;" aria-label="${escapeHtmlAttr(i18n?.nextBacklinkAria || "下一个反链块")}"><use xlink:href="#iconBlChevronRight"></use></svg>
</span>
</div>
${buildBacklinkContextControlRowHtml(contextControlState, i18n)}
<div class="protyle-breadcrumb__bar protyle-breadcrumb__bar--nowrap backlink-breadcrumb-row">${buildBacklinkBreadcrumbItemsHtml(
    breadcrumbItems,
  )}</div>
</div>
`;
}

/**
 * @param {any} documentLiElement
 * @param {any} [contextControlState]
 * @param {any} [i18n]
 */
function updateBacklinkContextControlRow(
  documentLiElement,
  contextControlState = {},
  i18n = {},
) {
  const controlRowElement = documentLiElement.querySelector(
    ".backlink-context-control-row",
  );
  const previousButtonElement = documentLiElement.querySelector(
    ".backlink-context-step-button.previous",
  );
  const nextButtonElement = documentLiElement.querySelector(
    ".backlink-context-step-button.next",
  );
  const stateGroupElement = documentLiElement.querySelector(
    ".backlink-context-state-group",
  );
  const budgetHintElement = documentLiElement.querySelector(
    ".backlink-context-budget-hint",
  );
  const matchHintElement = documentLiElement.querySelector(
    ".backlink-context-match-hint",
  );
  const normalizedState = normalizeBacklinkContextControlState(
    contextControlState,
    i18n,
  );

  if (controlRowElement) {
    controlRowElement.setAttribute(
      "data-context-level",
      normalizedState.levelLabel,
    );
  }
  if (previousButtonElement) {
    previousButtonElement.setAttribute(
      "aria-label",
      i18n?.stepPrevLevelAria || "切换到上一个上下文层级",
    );
    if (normalizedState.previousDisabled) {
      previousButtonElement.setAttribute("disabled", true);
    } else {
      previousButtonElement.removeAttribute?.("disabled");
    }
  }
  if (nextButtonElement) {
    nextButtonElement.setAttribute(
      "aria-label",
      i18n?.stepNextLevelAria || "切换到下一个上下文层级",
    );
    if (normalizedState.nextDisabled) {
      nextButtonElement.setAttribute("disabled", true);
    } else {
      nextButtonElement.removeAttribute?.("disabled");
    }
  }
  if (stateGroupElement) {
    stateGroupElement.innerHTML = buildBacklinkContextStateGroupHtml(
      normalizedState.contextVisibilityLevel,
      i18n,
    );
  }
  if (budgetHintElement) {
    budgetHintElement.textContent = normalizedState.budgetHint;
  }
  if (matchHintElement) {
    const matchHintTooltipTemplate = i18n?.contextMatchHintTooltip || "${x}命中，点击展开";
    const matchHintLabelTemplate = i18n?.contextMatchHintLabel || "${x}命中";
    const matchHintTooltip = normalizedState.matchSummaryText || (normalizedState.matchSourceLabel ? matchHintTooltipTemplate.replace("${x}", normalizedState.matchSourceLabel) : "");
    const matchHintText = normalizedState.matchSourceLabel ? matchHintLabelTemplate.replace("${x}", normalizedState.matchSourceLabel) : "";
    matchHintElement.setAttribute("data-tooltip-encoding", "none");
    matchHintElement.setAttribute("data-target-level", normalizedState.matchTargetLevel);
    matchHintElement.setAttribute("aria-label", matchHintTooltip);
    matchHintElement.removeAttribute?.("title");
    matchHintElement.textContent = matchHintText;
    if (normalizedState.isMatchHidden && normalizedState.matchSourceLabel) {
      matchHintElement.style.display = "";
    } else {
      matchHintElement.style.display = "none";
    }
  }
}

/**
 * @param {any} documentLiElement
 * @param {any} documentGroup
 * @param {any} [contextControlState]
 * @param {any} [options]
 */
export function updateBacklinkDocumentLiNavigation(
  documentLiElement,
  documentGroup,
  contextControlState = {},
  options = {},
) {
  if (!documentLiElement || !documentGroup || !documentGroup.activeBacklink) {
    return;
  }

  const showReferencedTargetBlock = options?.showReferencedTargetBlock ?? false;
  const onTargetBlockClick = options?.onTargetBlockClick ?? null;
  const i18n = options?.i18n || {};

  const progressElement = documentLiElement.querySelector(
    ".backlink-nav-progress",
  );
  const previousButton = documentLiElement.querySelector(
    ".previous-backlink-icon",
  );
  const nextButton = documentLiElement.querySelector(".next-backlink-icon");
  const textElement = documentLiElement.querySelector(".b3-list-item__text");
  const breadcrumbElement = documentLiElement.querySelector(".backlink-breadcrumb-row");
  const disableNavigation = documentGroup.backlinks.length <= 1;

  documentLiElement.setAttribute(
    "data-backlink-block-id",
    documentGroup.activeBacklink.backlinkBlock.id,
  );
  if (progressElement) {
    progressElement.textContent = documentGroup.progressText;
    // 同步补齐进度 tooltip（如 "第 1 条 / 共 3 条反链"），移除 title 避免双气泡
    const progressTooltip = buildBacklinkProgressTooltip(
      documentGroup.progressText,
      i18n,
    );
    progressElement.removeAttribute?.("title");
    if (progressTooltip) {
      progressElement.setAttribute?.("aria-label", progressTooltip);
    } else {
      progressElement.removeAttribute?.("aria-label");
    }
  }
  if (textElement) {
    const docName = String(
      documentGroup.documentName || textElement.textContent || "",
    ).trim();
    if (docName) {
      textElement.setAttribute?.("aria-label", docName);
      textElement.setAttribute?.("data-position", "parentE");
      textElement.setAttribute?.("data-tooltip-encoding", "none");
      textElement.setAttribute?.("data-delay", "200");
      textElement.classList?.add?.("ariaLabel");
      textElement.removeAttribute?.("title");
    } else {
      textElement.removeAttribute?.("aria-label");
      textElement.removeAttribute?.("title");
      textElement.removeAttribute?.("data-position");
      textElement.removeAttribute?.("data-tooltip-encoding");
      textElement.removeAttribute?.("data-delay");
      textElement.classList?.remove?.("ariaLabel");
    }
  }
  if (breadcrumbElement) {
    const breadcrumbItems = buildBacklinkBreadcrumbItems(
      documentGroup.activeBacklink,
    );
    breadcrumbElement.innerHTML = buildBacklinkBreadcrumbItemsHtml(breadcrumbItems);
    breadcrumbElement.removeAttribute?.("title");
  }
  updateBacklinkContextControlRow(documentLiElement, contextControlState, i18n);
  updateBacklinkTargetSection(
    documentLiElement,
    documentGroup.activeBacklink?.targetBlocks,
    showReferencedTargetBlock,
    onTargetBlockClick,
    i18n,
  );
  previousButton?.classList.toggle("disabled", disableNavigation);
  nextButton?.classList.toggle("disabled", disableNavigation);
}

/** @param {any} [options] */
export function createBacklinkDocumentListItemElement({
  documentGroup,
  i18n = {},
  contextControlState = {},
  parentElement,
  documentRef = globalThis.document,
  onDocumentClick,
  onMouseDown,
  onContextMenu,
  onToggle,
  onNavigate,
  onStepContextLevel,
  onBreadcrumbNavigate,
  onDeleteDocument,
  onIngestMaterial,
} = {}) {
  if (!documentGroup || !documentRef?.createElement) {
    return null;
  }

  const activeBacklink = documentGroup.activeBacklink;
  const documentLiElement = documentRef.createElement("div");
  documentLiElement.classList.add(
    "b3-list-item",
    "b3-list-item--hide-action",
    "list-item__document-name",
  );
  documentLiElement.setAttribute("data-node-id", documentGroup.documentId);
  documentLiElement.setAttribute(
    "data-backlink-block-id",
    activeBacklink?.backlinkBlock?.id || "",
  );
  documentLiElement.innerHTML = buildBacklinkDocumentListItemHtml({
    documentName: documentGroup.documentName,
    progressText: documentGroup.progressText,
    contextControlState,
    breadcrumbItems: buildBacklinkBreadcrumbItems(activeBacklink),
    i18n,
  });

  documentLiElement.addEventListener("mousedown", (event) => {
    onMouseDown?.(event);
  });
  documentLiElement.addEventListener("click", (event) => {
    onDocumentClick?.(event);
  });
  documentLiElement.addEventListener("contextmenu", (event) => {
    onContextMenu?.(event);
  });

  documentLiElement
    .querySelector(".b3-list-item__toggle")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onToggle?.(documentLiElement);
    });

  documentLiElement
    .querySelector(".backlink-action-delete")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onDeleteDocument?.(documentGroup, documentLiElement);
    });

  const ingestBtn = documentLiElement.querySelector(".backlink-action-ingest");
  if (ingestBtn) {
    ingestBtn.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    ingestBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onIngestMaterial?.(documentGroup, documentLiElement, event.target);
    });
  }

  documentLiElement.addEventListener("mousedown", (event) => {
    if (event.button !== 1) {
      return;
    }
    event.stopPropagation();
    event.preventDefault();
    onToggle?.(event.currentTarget);
  });

  documentLiElement
    .querySelector(".backlink-context-step-button.previous")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onStepContextLevel?.(documentLiElement, "previous");
    });

  documentLiElement
    .querySelector(".backlink-context-step-button.next")
    ?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      onStepContextLevel?.(documentLiElement, "next");
    });

  documentLiElement
    .querySelector(".backlink-context-state-group")
    ?.addEventListener("click", (event) => {
      const contextLevel = getBacklinkContextStateLevelFromTarget(event.target);
      if (!contextLevel) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onStepContextLevel?.(documentLiElement, contextLevel);
    });

  documentLiElement
    .querySelector(".backlink-context-match-hint")
    ?.addEventListener("click", (event) => {
      const targetLevel = event.currentTarget?.getAttribute("data-target-level");
      if (!targetLevel) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onStepContextLevel?.(documentLiElement, targetLevel);
    });

  documentLiElement
    .querySelector(".backlink-breadcrumb-row")
    ?.addEventListener("click", (event) => {
      const breadcrumbItem = event.target?.closest?.(".backlink-breadcrumb__item");
      const blockId = breadcrumbItem?.getAttribute?.("data-node-id") || "";
      if (!blockId) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      documentLiElement
        .querySelectorAll?.(".backlink-breadcrumb__item")
        ?.forEach?.((el) =>
          el.classList?.remove?.(
            "backlink-breadcrumb__item--selected",
            "backlink-breadcrumb__item--current",
            "active",
          ),
        );
      breadcrumbItem.classList?.add?.(
        "backlink-breadcrumb__item--selected",
        "active",
      );
      onBreadcrumbNavigate?.(documentLiElement, blockId);
    });

  documentLiElement
    .querySelector(".previous-backlink-icon")
    ?.addEventListener("click", (event) => {
      onNavigate?.(event, "previous");
      event.stopPropagation();
    });

  documentLiElement
    .querySelector(".next-backlink-icon")
    ?.addEventListener("click", (event) => {
      onNavigate?.(event, "next");
      event.stopPropagation();
    });

  parentElement?.append?.(documentLiElement);
  return documentLiElement;
}
