import {
  getBacklinkSourceWindowByLevel,
  getBacklinkSourceWindowCandidateBlockIds,
  getBacklinkSourceWindowCollapsedBlockIds,
} from "../../service/backlink/backlink-source-window.js";

export function syncBacklinkDocumentProtyleState(editor, deps) {
  const {
    backlinkDocumentFoldMap,
    backlinkProtyleItemFoldMap,
    backlinkProtyleHeadingExpandMap,
    captureBacklinkProtyleState,
    markBacklinkDocumentFoldState,
  } = deps;

  const protyleState = captureBacklinkProtyleState(editor);
  if (!protyleState) {
    return;
  }

  markBacklinkDocumentFoldState(
    backlinkDocumentFoldMap,
    protyleState.backlinkRootId,
    protyleState.isFolded,
  );

  let foldSet = backlinkProtyleItemFoldMap.get(protyleState.backlinkBlockId);
  if (!foldSet) {
    foldSet = new Set();
  }
  foldSet.clear();
  for (const nodeId of protyleState.foldedItemIds) {
    foldSet.add(nodeId);
  }
  backlinkProtyleItemFoldMap.set(protyleState.backlinkBlockId, foldSet);
  backlinkProtyleHeadingExpandMap.set(
    protyleState.backlinkBlockId,
    protyleState.expandHeadingMore,
  );
}

let currentCardObserver = null;

export function clearBacklinkCardObserver() {
  if (currentCardObserver) {
    currentCardObserver.disconnect();
    currentCardObserver = null;
  }
}

export function batchRenderBacklinkDocumentGroups({
  backlinkDocumentArray = [],
  backlinkDataArray = [],
  backlinkDocumentActiveIndexMap,
  backlinkULElement,
  deps,
}) {
  const {
    groupBacklinksByDocument,
    isArrayEmpty,
    documentRef = globalThis.document,
    emptyContentText = "",
    createDocumentListItemElement,
    renderDocumentGroup,
    backlinkDocumentFoldMap = null,
    IntersectionObserverCtor = globalThis.IntersectionObserver,
  } = deps;

  clearBacklinkCardObserver();

  const backlinkDocumentGroupArray = groupBacklinksByDocument(
    backlinkDocumentArray,
    backlinkDataArray,
    backlinkDocumentActiveIndexMap,
  );
  if (isArrayEmpty(backlinkDocumentGroupArray)) {
    const pElement = documentRef.createElement("p");
    if (pElement.style) {
      pElement.style.padding = "5px 15px";
    }
    pElement.innerText = emptyContentText;
    backlinkULElement.append(pElement);
    return backlinkDocumentGroupArray;
  }

  // 视口懒加载调度：支持 IntersectionObserver 时，视口外卡片延迟挂载 Protyle，大幅降低首屏卡顿
  const canUseObserver = typeof IntersectionObserverCtor === "function";
  let observer = null;
  const pendingLazyRenderMap = new Map();

  if (canUseObserver) {
    try {
      observer = new IntersectionObserverCtor((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const renderFn = pendingLazyRenderMap.get(entry.target);
            if (renderFn) {
              pendingLazyRenderMap.delete(entry.target);
              observer.unobserve(entry.target);
              renderFn();
            }
          }
        }
      }, {
        root: backlinkULElement?.closest?.(".sy__backlink") || null,
        rootMargin: "200px 0px",
      });
      currentCardObserver = observer;
    } catch {
      observer = null;
    }
  }

  for (const documentGroup of backlinkDocumentGroupArray) {
    const cardElement = documentRef.createElement("li");
    cardElement.classList?.add?.("backlink-card");

    const documentLiElement = createDocumentListItemElement(documentGroup, cardElement);
    const bodyElement = documentRef.createElement("div");
    if (bodyElement.style) {
      bodyElement.style.minHeight = "auto";
    }
    bodyElement.setAttribute?.("data-backlink-root-id", documentGroup.documentId);
    bodyElement.classList?.add?.("backlink-document-body");

    const editorElement = documentRef.createElement("div");
    editorElement.classList?.add?.("backlink-document-editor");
    if (editorElement.style) {
      editorElement.style.minHeight = "auto";
    }
    editorElement.setAttribute?.("data-backlink-root-id", documentGroup.documentId);

    const targetSectionContainer = documentRef.createElement("div");
    targetSectionContainer.classList?.add?.("backlink-target-section-container");

    bodyElement.append?.(editorElement);
    bodyElement.append?.(targetSectionContainer);

    cardElement.append?.(bodyElement);
    backlinkULElement.append(cardElement);

    const isFolded = backlinkDocumentFoldMap?.get?.(documentGroup.documentId) === true;
    if (isFolded) {
      bodyElement.classList?.add?.("fn__none");
      documentLiElement?.classList?.add?.("backlink-hide");
      documentLiElement
        ?.querySelector?.(".b3-list-item__arrow")
        ?.classList?.remove?.("b3-list-item__arrow--open");
      // 折叠状态不挂载 Protyle，等待展开时按需挂载
      continue;
    }

    if (observer && typeof observer.observe === "function") {
      pendingLazyRenderMap.set(cardElement, () => {
        renderDocumentGroup(documentGroup, documentLiElement, editorElement);
      });
      observer.observe(cardElement);
    } else {
      renderDocumentGroup(documentGroup, documentLiElement, editorElement);
    }
  }
  return backlinkDocumentGroupArray;
}

export function renderBacklinkDocumentGroup({
  documentGroup,
  documentLiElement,
  editorElement,
  backlinkDocumentEditorMap,
  backlinkDocumentViewState,
  // 显式入参替代跨调用的一次性闩锁（skipNextPreviewStateCaptureBlockIdSet）：
  // 调用方（如 bulk 批量切层）声明本次重渲染不回捕旧预览状态，避免闩锁滞留误杀后续捕获
  skipPreviousPreviewStateCapture = false,
  deps,
}) {
  if (
    !documentGroup ||
    !documentLiElement ||
    !editorElement ||
    !documentGroup.activeBacklink
  ) {
    return null;
  }

  const {
    updateBacklinkDocumentLiNavigation,
    syncBacklinkDocumentProtyleState,
    removeEditor,
    ProtyleCtor,
    app,
    buildBacklinkDocumentRenderOptions,
    getBacklinkDocumentRenderState,
    applyCreatedBacklinkProtyleState,
    addEditor,
    getEditorByDocumentId = (documentId) =>
      backlinkDocumentEditorMap?.get?.(documentId) ?? null,
  } = deps;

  updateBacklinkDocumentLiNavigation(documentLiElement, documentGroup);

  const existingEditor = getEditorByDocumentId(documentGroup.documentId);
  if (existingEditor) {
    if (!skipPreviousPreviewStateCapture) {
      syncBacklinkDocumentProtyleState(existingEditor);
    }
    existingEditor.destroy();
    removeEditor(existingEditor);
  }

  editorElement.innerHTML = "";
  const activeBacklink = documentGroup.activeBacklink;
  const renderState = getBacklinkDocumentRenderState(
    backlinkDocumentViewState,
    documentGroup.documentId,
  );
  const showFullDocument = renderState.showFullDocument;
  const contextVisibilityLevel = renderState.contextVisibilityLevel;
  const editor = new ProtyleCtor(
    app,
    editorElement,
    buildBacklinkDocumentRenderOptions({
      documentId: documentGroup.documentId,
      activeBacklink,
      contextVisibilityLevel,
      showFullDocument,
    }),
  );

  applyCreatedBacklinkProtyleState({
    backlinkData: activeBacklink,
    documentLiElement,
    protyle: editor,
    contextVisibilityLevel,
    showFullDocument,
  });

  editor.protyle.notebookId = activeBacklink.backlinkBlock.box;
  // 文档维度的登记由 editorRegistry 统一写入（数组与 Map 双轨同步收敛到单一入口）
  addEditor(editor, documentGroup.documentId);
  return editor;
}

function canApplySourceWindowFiltering({
  backlinkData,
  backlinkBlockId = "",
  contextVisibilityLevel = "core",
  protyleContentElement,
}) {
  if (!protyleContentElement?.querySelector) {
    return false;
  }

  const sourceWindow = getBacklinkSourceWindowByLevel(
    backlinkData,
    contextVisibilityLevel,
  );
  const candidateBlockIds = getBacklinkSourceWindowCandidateBlockIds({
    backlinkBlockId,
    sourceWindow,
  });

  for (const blockId of candidateBlockIds) {
    if (protyleContentElement.querySelector(`[data-node-id='${blockId}']`)) {
      return true;
    }
  }

  return false;
}

export function applyCreatedBacklinkProtyleState({
  backlinkData,
  documentLiElement,
  protyle,
  contextVisibilityLevel = "core",
  showFullDocument = false,
  deps,
}) {
  const {
    emitLoadedProtyleStatic,
    getBacklinkDocumentRenderState,
    backlinkDocumentViewState,
    expandBacklinkDocument,
    collapseBacklinkDocument,
    expandAllListItemNode,
    expandBacklinkHeadingMore,
    backlinkProtyleItemFoldMap,
    foldListItemNodeByIdSet,
    hideBlocksOutsideBacklinkSourceWindow,
    defaultExpandedListItemLevel,
    expandListItemNodeByDepth,
    getElementsBeforeDepth,
    getElementsAtDepth,
    syHasChildListNode,
    backlinkProtyleHeadingExpandMap,
    queryParams,
    sanitizeBacklinkKeywords,
    splitKeywordStringToArray,
    highlightElementTextByCss,
    delayedTwiceRefresh,
  } = deps;

  emitLoadedProtyleStatic?.(protyle);

  const protyleContentElement = protyle?.protyle?.contentElement;
  if (!protyleContentElement || !backlinkData?.backlinkBlock) {
    return;
  }

  const backlinkBlockId = backlinkData.backlinkBlock.id;
  const backlinkRootId = backlinkData.backlinkBlock.root_id;
  const currentDocumentRenderState = getBacklinkDocumentRenderState(
    backlinkDocumentViewState,
    backlinkRootId,
  );
  const applySourceWindowFiltering = () => {
    if (
      !canApplySourceWindowFiltering({
        backlinkData,
        backlinkBlockId,
        contextVisibilityLevel,
        protyleContentElement,
      })
    ) {
      return;
    }

    hideBlocksOutsideBacklinkSourceWindow?.(
      backlinkData,
      protyleContentElement,
      contextVisibilityLevel,
    );
  };
  const applyPlannerCollapsedListItems = () => {
    const sourceWindow = getBacklinkSourceWindowByLevel(
      backlinkData,
      contextVisibilityLevel,
    );
    const collapsedBlockIds = getBacklinkSourceWindowCollapsedBlockIds(sourceWindow);
    if (!Array.isArray(collapsedBlockIds) || collapsedBlockIds.length <= 0) {
      return false;
    }

    return Boolean(
      foldListItemNodeByIdSet(protyleContentElement, new Set(collapsedBlockIds)),
    );
  };

  if (currentDocumentRenderState.isFolded) {
    collapseBacklinkDocument(documentLiElement);
  } else if (showFullDocument) {
    expandBacklinkDocument(documentLiElement);
  }

  if (showFullDocument) {
    expandAllListItemNode(protyleContentElement);
    expandBacklinkHeadingMore(protyleContentElement);
  } else {
    const foldIdSet = backlinkProtyleItemFoldMap.get(backlinkBlockId);
    if (foldIdSet) {
      foldListItemNodeByIdSet(protyleContentElement, foldIdSet);
    } else if (applyPlannerCollapsedListItems()) {
      // Planner-controlled collapsed items take precedence over default depth expansion.
    } else if (contextVisibilityLevel === "extended") {
      expandAllListItemNode(protyleContentElement);
    } else if (
      contextVisibilityLevel === "nearby" &&
      defaultExpandedListItemLevel >= 0
    ) {
      expandListItemNodeByDepth(
        protyleContentElement,
        Math.max(defaultExpandedListItemLevel + 1, 1),
        {
          getElementsBeforeDepth,
          getElementsAtDepth,
          syHasChildListNode,
        },
      );
    } else if (defaultExpandedListItemLevel > 0) {
      expandListItemNodeByDepth(
        protyleContentElement,
        defaultExpandedListItemLevel,
        {
          getElementsBeforeDepth,
          getElementsAtDepth,
          syHasChildListNode,
        },
      );
    }

    if (
      contextVisibilityLevel === "nearby" ||
      contextVisibilityLevel === "extended" ||
      backlinkProtyleHeadingExpandMap.get(backlinkBlockId)
    ) {
      expandBacklinkHeadingMore(protyleContentElement);
    }
  }

  if (!showFullDocument) {
    applySourceWindowFiltering();
  }

  const keywordArray = sanitizeBacklinkKeywords(
    splitKeywordStringToArray(queryParams.backlinkKeywordStr),
  );
  highlightElementTextByCss(documentLiElement, keywordArray);
  delayedTwiceRefresh(() => {
    // 编辑器可能在延迟窗口内被销毁/重渲染（DOM 已 detach），
    // 此时跳过重放，避免对游离节点做过滤与高亮
    if (protyleContentElement.isConnected === false) {
      return;
    }
    if (!showFullDocument) {
      applySourceWindowFiltering();
    }
    highlightElementTextByCss(protyleContentElement, keywordArray);
  }, 100);
  protyleContentElement.addEventListener("touchend", (event) => {
    event.stopPropagation();
  });
}
