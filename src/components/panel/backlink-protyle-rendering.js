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
let currentPendingLazyRenderMap = new Map();

export function safeDestroyProtyle(editor) {
  if (!editor) {
    return;
  }
  try {
    const wsModel = editor.protyle?.ws;
    const rawWs = wsModel?.ws;
    if (rawWs && typeof rawWs === "object") {
      const isConnecting =
        (typeof WebSocket !== "undefined" && rawWs.readyState === WebSocket.CONNECTING) ||
        rawWs.readyState === 0;

      if (isConnecting) {
        // 如果底层 WebSocket 还在建立连接过程中，直接 close 会触发浏览器的
        // "WebSocket is closed before the connection is established" 报错。
        // 清理监听并延后到 onopen 完成握手后再安全关闭。
        rawWs.onerror = null;
        rawWs.onmessage = null;
        rawWs.onclose = null;
        rawWs.onopen = () => {
          try {
            rawWs.close();
          } catch {}
        };
        // 置空 Model 上的 ws 引用，防止接下来的 wsModel.destroy() 重复调用 rawWs.close()
        wsModel.ws = null;
      }
    }
    if (typeof wsModel?.destroy === "function") {
      wsModel.destroy();
    }
  } catch {}
  try {
    if (typeof editor.destroy === "function") {
      editor.destroy();
    }
  } catch {}
}

export function findScrollContainer(element) {
  if (!element || typeof element.closest !== "function") {
    return null;
  }
  // 优先识别真正承担滚动职责的容器；Dock 模式下 .sy__backlink 是 overflow: visible，
  // 真正滚动容器是外层的 .backlinkList
  const primaryScrollContainer = element.closest(
    ".backlinkList, .backlink-panel-document-bottom__area, .protyle-content",
  );
  if (primaryScrollContainer) {
    return primaryScrollContainer;
  }
  const backlinkContainer = element.closest(".sy__backlink");
  if (backlinkContainer) {
    const style = globalThis.getComputedStyle?.(backlinkContainer);
    if (
      !style ||
      style.overflowY === "auto" ||
      style.overflowY === "scroll" ||
      style.overflowY === "overlay"
    ) {
      return backlinkContainer;
    }
  }
  let parent = element.parentElement;
  while (parent && parent !== globalThis.document?.body) {
    const style = globalThis.getComputedStyle?.(parent);
    if (style && (style.overflowY === "auto" || style.overflowY === "scroll")) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return backlinkContainer || null;
}

export function isElementInViewport(element, container = null, buffer = 200) {
  if (!element || typeof element.getBoundingClientRect !== "function") {
    return true;
  }
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }
  const viewportTop = -buffer;
  const viewportBottom = (globalThis.innerHeight || 800) + buffer;
  if (!container || typeof container.getBoundingClientRect !== "function") {
    return rect.bottom >= viewportTop && rect.top <= viewportBottom;
  }
  const containerRect = container.getBoundingClientRect();
  const top = Math.max(viewportTop, containerRect.top - buffer);
  const bottom = Math.min(viewportBottom, containerRect.bottom + buffer);
  return rect.bottom >= top && rect.top <= bottom;
}

export function clearBacklinkCardObserver() {
  if (currentCardObserver) {
    try {
      currentCardObserver.disconnect();
    } catch {}
    currentCardObserver = null;
  }
  currentPendingLazyRenderMap.clear();
}

export function observeBacklinkCardLazyRender(cardElement, renderFn) {
  if (
    !cardElement ||
    !currentCardObserver ||
    typeof currentCardObserver.observe !== "function"
  ) {
    return false;
  }
  currentPendingLazyRenderMap.set(cardElement, renderFn);
  try {
    currentCardObserver.observe(cardElement);
    return true;
  } catch {
    return false;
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

  if (canUseObserver) {
    try {
      const observerRoot =
        findScrollContainer(backlinkULElement) ||
        backlinkULElement?.closest?.(".sy__backlink") ||
        null;
      currentCardObserver = new IntersectionObserverCtor((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const renderFn = currentPendingLazyRenderMap.get(entry.target);
            if (renderFn) {
              currentPendingLazyRenderMap.delete(entry.target);
              try {
                currentCardObserver?.unobserve?.(entry.target);
              } catch {}
              renderFn();
            }
          }
        }
      }, {
        root: observerRoot,
        rootMargin: "200px 0px",
      });
    } catch {
      currentCardObserver = null;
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

    if (currentCardObserver && typeof currentCardObserver.observe === "function") {
      // 未进入视口的未挂载卡片给预估高度占位，避免几十张空卡片同时挤入视口并发创建 Protyle
      if (editorElement.style) {
        editorElement.style.minHeight = "96px";
      }
      observeBacklinkCardLazyRender(cardElement, () => {
        renderDocumentGroup(documentGroup, documentLiElement, editorElement);
      });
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
  const renderState = getBacklinkDocumentRenderState(
    backlinkDocumentViewState,
    documentGroup.documentId,
  );

  const isFolded =
    renderState?.isFolded === true ||
    deps?.isDocumentFolded?.(documentGroup.documentId) === true ||
    deps?.backlinkDocumentFoldMap?.get?.(documentGroup.documentId) === true ||
    Boolean(documentLiElement?.classList?.contains?.("backlink-hide")) ||
    Boolean(documentLiElement?.nextElementSibling?.classList?.contains?.("fn__none"));

  if (isFolded) {
    if (existingEditor) {
      if (!skipPreviousPreviewStateCapture) {
        syncBacklinkDocumentProtyleState(existingEditor);
      }
      safeDestroyProtyle(existingEditor);
      removeEditor(existingEditor);
    }
    if (editorElement) {
      editorElement.innerHTML = "";
    }
    return null;
  }

  const cardElement =
    (typeof documentLiElement.closest === "function"
      ? documentLiElement.closest("li.backlink-card")
      : null) || documentLiElement.parentElement;
  const scrollContainer = findScrollContainer(documentLiElement);

  const inViewport = isElementInViewport(cardElement, scrollContainer);

  if (
    !inViewport &&
    observeBacklinkCardLazyRender(cardElement, () => {
      renderBacklinkDocumentGroup({
        documentGroup,
        documentLiElement,
        editorElement,
        backlinkDocumentEditorMap,
        backlinkDocumentViewState,
        skipPreviousPreviewStateCapture,
        deps,
      });
    })
  ) {
    if (existingEditor) {
      if (!skipPreviousPreviewStateCapture) {
        syncBacklinkDocumentProtyleState(existingEditor);
      }
      safeDestroyProtyle(existingEditor);
      removeEditor(existingEditor);
    }
    if (editorElement) {
      editorElement.innerHTML = "";
    }
    return null;
  }

  // 即将挂载新编辑器，若在懒加载队列中则移除并注销观察
  if (cardElement && currentCardObserver) {
    currentPendingLazyRenderMap.delete(cardElement);
    try {
      currentCardObserver.unobserve(cardElement);
    } catch {}
  }

  // 为容器保持占位高度，防止销毁后容器高度瞬间塌陷为 0，引发下方卡片瞬移进视口
  const prevHeight = editorElement?.offsetHeight || 0;
  if (prevHeight > 0 && editorElement?.style) {
    editorElement.style.minHeight = `${prevHeight}px`;
  }

  if (existingEditor) {
    if (!skipPreviousPreviewStateCapture) {
      syncBacklinkDocumentProtyleState(existingEditor);
    }
    safeDestroyProtyle(existingEditor);
    removeEditor(existingEditor);
  }

  editorElement.innerHTML = "";
  const activeBacklink = documentGroup.activeBacklink;
  const showFullDocument = renderState.showFullDocument;
  const contextVisibilityLevel = renderState.contextVisibilityLevel;
  const baseRenderOptions = buildBacklinkDocumentRenderOptions({
    documentId: documentGroup.documentId,
    activeBacklink,
    contextVisibilityLevel,
    showFullDocument,
  }) || {};
  const originalAfter = baseRenderOptions.after;
  let editor = null;
  const renderOptions = {
    ...baseRenderOptions,
    after: (protyleInstance) => {
      if (typeof originalAfter === "function") {
        originalAfter(protyleInstance);
      }
      const targetEditor = editor || protyleInstance;
      if (typeof targetEditor?.__backlinkAfterRender === "function") {
        targetEditor.__backlinkAfterRender();
      }
    },
  };
  // 不可传入 { websocket: false }：思源 Protyle 构造器在 websocket === false 时
  // 会跳过 getDoc/renderBacklink 与 removeLoading，导致编辑器永久停留转圈遮罩。
  // 销毁阶段已通过 safeDestroyProtyle 安全清理 CONNECTING/OPEN 的 WebSocket。
  editor = new ProtyleCtor(
    app,
    editorElement,
    renderOptions,
  );

  editor.protyle.notebookId = activeBacklink.backlinkBlock.box;
  // 先把 editor 登记入库，确保后续任何状态查询都能即时获取已有 editor 实例（阻断重入）
  addEditor(editor, documentGroup.documentId);

  applyCreatedBacklinkProtyleState({
    backlinkData: activeBacklink,
    documentLiElement,
    protyle: editor,
    contextVisibilityLevel,
    showFullDocument,
  });

  // 渲染完成解除固定 minHeight 占位
  if (editorElement?.style) {
    editorElement.style.minHeight = "auto";
  }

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
  const applyPostRenderPass = () => {
    // 编辑器可能在延迟窗口内被销毁/重渲染（DOM 已 detach），
    // 此时跳过重放，避免对游离节点做过滤与高亮
    if (protyleContentElement.isConnected === false) {
      return;
    }
    if (!showFullDocument) {
      applySourceWindowFiltering();
    }
    highlightElementTextByCss(protyleContentElement, keywordArray);
  };
  if (protyle && typeof protyle === "object") {
    // 在 Protyle getDoc -> onGet -> removeLoading 完成的 after 钩子中立即精准应用窗口过滤与高亮
    protyle.__backlinkAfterRender = applyPostRenderPass;
  }
  delayedTwiceRefresh(applyPostRenderPass, 100);
  protyleContentElement.addEventListener("touchend", (event) => {
    event.stopPropagation();
  });
}
