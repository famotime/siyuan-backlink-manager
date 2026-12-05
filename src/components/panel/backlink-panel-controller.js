import { EnvConfig } from "@/config/EnvConfig";
import { CacheManager } from "@/config/CacheManager";
import { BacklinkFilterPanelAttributeService } from "@/service/setting/BacklinkPanelFilterCriteriaService";
import { SettingService } from "@/service/setting/SettingService";
import {
  getBacklinkPanelData,
  getBacklinkPanelRenderData,
} from "@/service/backlink/backlink-data";
import {
  isArrayEmpty,
  isArrayNotEmpty,
  isSetEmpty,
  isSetNotEmpty,
} from "@/utils/array-util";
import {
  clearProtyleGutters,
  getElementsAtDepth,
  getElementsBeforeDepth,
  highlightElementTextByCss,
  syHasChildListNode,
} from "@/utils/html-util";
import { splitKeywordStringToArray } from "@/utils/string-util";
import { createGenerationToken } from "@/utils/async-generation";
import { delayedTwiceRefresh } from "@/utils/timing-util";
import { getBlockIsFolded, getDocInfo, removeDocByID } from "@/utils/api";
import { getOpenTabActionByZoomIn } from "@/utils/siyuan-util";
import { Constants, openMobileFileById, openTab, Protyle, Menu, confirm, showMessage } from "siyuan";
import {
  requestDeleteSourceDocument,
  performOptimisticDocumentRemoval,
} from "./backlink-document-deletion.js";
import { performMaterialIngest } from "./backlink-panel-controller-ingest.js";
import {
  getCyclicBacklinkIndex,
  groupBacklinksByDocument,
} from "./backlink-document-navigation.js";
import {
  buildBacklinkDocumentRenderOptions,
  getBacklinkDocumentClickAction,
  getBacklinkDocumentOpenArea,
  getBacklinkDocumentTargetRole,
  shouldHandleBacklinkDocumentClick,
} from "./backlink-document-interaction.js";
import { createBacklinkPanelOpenActions } from "./backlink-panel-controller-open-actions.js";
import {
  activateBacklinkDocumentMainArea,
  getBacklinkDocumentOpenTarget,
  getBacklinkDocumentPreClickOpenArea,
  getBacklinkDocumentWndElementFromProtyle,
  getBacklinkDocumentWndElementFromTarget,
  mergeBacklinkDocumentOpenTargetIntoTabOptions,
  resolveBacklinkDocumentCtrlLeftClickOpenAreaFromCache,
  resolveBacklinkDocumentOpenArea,
} from "./backlink-document-open-target.js";
import { navigateToOpenedDocumentBlock } from "./backlink-opened-document.js";
import {
  createBacklinkDocumentListItemElement,
  updateBacklinkDocumentLiNavigation,
  updateBacklinkTargetSection,
} from "./backlink-document-row.js";
import {
  captureBacklinkProtyleState,
  collapseAllListItemNode,
  expandAllListItemNode,
  expandBacklinkHeadingMore,
  expandListItemNodeByDepth,
  foldListItemNodeByIdSet,
  navigateToBacklinkBreadcrumbBlock,
} from "./backlink-protyle-dom.js";
import {
  hideBlocksOutsideBacklinkSourceWindow,
} from "./backlink-protyle-visibility.js";
import {
  applyCreatedBacklinkProtyleState,
  batchRenderBacklinkDocumentGroups,
  clearBacklinkCardObserver,
  renderBacklinkDocumentGroup as renderBacklinkDocumentGroupByHelper,
  safeDestroyProtyle,
  syncBacklinkDocumentProtyleState,
} from "./backlink-protyle-rendering.js";
import {
  resetBacklinkQueryParameters,
} from "./backlink-panel-query-params.js";
import { createBacklinkPanelActionHandlers } from "./backlink-panel-controller-actions.js";
import { createBacklinkPanelBulkActions } from "./backlink-panel-controller-bulk.js";
import { createBacklinkPanelRenderBindings } from "./backlink-panel-controller-composition.js";
import { buildBacklinkContextControlState } from "./backlink-panel-header.js";
import { createBacklinkPanelInitCoordinator } from "./backlink-panel-controller-init.js";
import { createBacklinkPanelNavigationActions } from "./backlink-panel-controller-navigation.js";
import {
  cycleBacklinkDocumentVisibilityLevel,
  getBacklinkDocumentRenderState,
  markBacklinkDocumentExpanded,
  markBacklinkDocumentFoldState,
  markBacklinkDocumentFullView,
  markBacklinkDocumentVisibilityLevel,
} from "./backlink-document-view-state.js";
import { sanitizeBacklinkKeywords } from "./backlink-panel-formatting.js";
import {
  findBacklinkDocumentRenderTargets,
} from "./backlink-document-editor-targets.js";
import {
  buildBacklinkPanelInitStrategy,
  resolveBacklinkPanelFocusRefresh,
} from "./backlink-panel-focus-refresh.js";
import { createBacklinkPanelDataCoordinator } from "./backlink-panel-controller-data.js";
import { createBacklinkPreviewRenderCoordinator } from "./backlink-panel-controller-rendering.js";
import { resolveBacklinkPanelRefreshRootId } from "./backlink-panel-refresh.js";
import {
  createDocumentGroupRefreshTracker,
  createEditorRegistry,
} from "./backlink-panel-controller-runtime.js";

// 依赖的图片悬浮预览插件名：反链面板内创建 protyle 后向其重放
// loaded-protyle-static 事件以联动悬浮预览能力（跨插件约定，集中一处便于调整）
const IMAGE_PIN_PREVIEW_PLUGIN_NAME = "syplugin-image-pin-preview";

export function createBacklinkPanelController(state) {
  let preClickOpenArea = "focus";
  let lastKnownFocusedWndElement = null;
  let detachDocumentInteractionTracking = null;
  let detachULEvents = null;
  // 数据管线代际守卫：initBaseData / 组内刷新可并发触发，过期流程不得写入状态
  const dataGeneration = createGenerationToken();
  const editorRegistry = createEditorRegistry(state);
  const { getEditors, addEditor, removeEditor, clearEditors } = editorRegistry;

  function emitLoadedProtyleStatic(protyle) {
    EnvConfig.ins.plugin?.app?.plugins?.forEach?.((item) => {
      if (item.name !== IMAGE_PIN_PREVIEW_PLUGIN_NAME) {
        return;
      }
      item.eventBus?.emit?.("loaded-protyle-static", {
        protyle: protyle.protyle,
      });
    });
  }

  function updateLastCriteria() {
    if (!state.rootId || !state.queryParams) {
      return;
    }
    BacklinkFilterPanelAttributeService.ins.updatePanelCriteria(state.rootId, {
      queryParams: state.queryParams,
      backlinkPanelFilterViewExpand: state.panelBacklinkViewExpand,
    });
  }

  function initEvent() {
    const ulElement = state.backlinkULElement;
    if (!ulElement) {
      return;
    }
    detachULEvents?.();

    const handleMouseLeave = () => {
      clearProtyleGutters(ulElement);
    };
    const handleMouseMove = (event) => {
      const target = event.target;
      if (
        (target && target.classList?.contains("b3-list-item__text")) ||
        target?.classList?.contains("list-item__document-name")
      ) {
        clearProtyleGutters(ulElement);
      }
    };
    const handleKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        const target = event.target;
        const documentLi =
          target?.closest?.(".list-item__document-name") ||
          target?.closest?.(".backlink-card")?.querySelector?.(".list-item__document-name");
        const docId = documentLi?.getAttribute?.("data-node-id");
        if (docId) {
          const docGroup = state.backlinkDocumentGroupArray?.find(
            (g) => g.documentId === docId
          );
          if (docGroup) {
            event.preventDefault();
            event.stopPropagation();
            handleIngestMaterial(docGroup, documentLi, target);
          }
        }
      }
    };

    ulElement.addEventListener("mouseleave", handleMouseLeave);
    ulElement.addEventListener("mousemove", handleMouseMove);
    ulElement.addEventListener("keydown", handleKeyDown);

    detachULEvents = () => {
      ulElement.removeEventListener("mouseleave", handleMouseLeave);
      ulElement.removeEventListener("mousemove", handleMouseMove);
      ulElement.removeEventListener("keydown", handleKeyDown);
    };

    if (!detachDocumentInteractionTracking) {
      detachDocumentInteractionTracking = attachDocumentInteractionTracking();
    }
  }

  function handleDeleteDocument(documentGroup, documentLiElement) {
    const documentId =
      documentGroup?.documentId ||
      documentLiElement?.getAttribute?.("data-node-id") ||
      "";
    const documentName =
      documentGroup?.documentName ||
      documentLiElement?.querySelector?.(".b3-list-item__text")?.textContent?.trim() ||
      "";
    return requestDeleteSourceDocument({
      documentId,
      documentName,
      currentRootId: state.rootId,
      i18n: EnvConfig.ins.i18n,
      getDocInfoFn: getDocInfo,
      removeDocByIDFn: removeDocByID,
      confirmFn: typeof confirm === "function" ? confirm : globalThis?.confirm,
      showMessageFn: typeof showMessage === "function" ? showMessage : null,
      onRemovalSuccess: () => {
        performOptimisticDocumentRemoval({
          state,
          documentId,
          editorRegistry,
          detachDocumentGroupRefreshTracking,
          backlinkULElement: state.backlinkULElement,
        });
      },
    });
  }

  function handleIngestMaterial(documentGroup, documentLiElement, eventTarget = null) {
    return performMaterialIngest({
      documentGroup,
      documentLiElement,
      eventTarget,
      state,
      i18n: EnvConfig.ins.i18n,
      showMessageFn: typeof showMessage === "function" ? showMessage : null,
      onShowSnackbar: (message, undoRecord) => {
        if (state.onShowSnackbar) {
          state.onShowSnackbar(message, undoRecord);
        }
      },
      onShowCascadeDialog: (dialogPayload) => {
        if (state.onShowCascadeDialog) {
          state.onShowCascadeDialog(dialogPayload);
        }
      },
      onSelectLandingPosition: state.onSelectLandingPosition
        ? (payload) => state.onSelectLandingPosition(payload)
        : null,
    });
  }

  function handleOpenContextMenu({ event, documentId, backlinkBlockId, target }) {
    const i18n = EnvConfig.ins.i18n;
    if (typeof Menu === "function") {
      try {
        const menu = new Menu();
        menu.addItem({
          icon: "iconLayoutRight",
          label: i18n?.menuOpenRight || "在右侧分屏打开",
          click: () => {
            openBlockTab(documentId, backlinkBlockId, { openArea: "right" });
          },
        });
        menu.addItem({
          icon: "iconFile",
          label: i18n?.menuOpenTab || "在新页签打开",
          click: () => {
            openBlockTab(documentId, backlinkBlockId, { openArea: "main" });
          },
        });
        menu.addSeparator();
        // siyuan.d.ts 中将 warning 误声明为 waring，但内核 app/src/menus/Menu.ts 实际读取 warning
        menu.addItem(/** @type {any} */ ({
          icon: "iconBlTrash",
          label: i18n?.menuDeleteDoc || "删除文档",
          warning: true,
          click: () => {
            handleDeleteDocument({ documentId }, target);
          },
        }));
        menu.open({
          x: event.clientX,
          y: event.clientY,
        });
        return;
      } catch (_) {
        // 降级回退到默认行为
      }
    }
    openBlockTab(documentId, backlinkBlockId, { openArea: "right" });
  }

  function attachDocumentInteractionTracking() {
    const documentRef = state.backlinkULElement?.ownerDocument || document;
    const eventBus = EnvConfig.ins.plugin?.eventBus;
    if (!documentRef?.addEventListener) {
      return () => {};
    }

    const panelOpenActions = createBacklinkPanelOpenActions({
      state,
      getBacklinkDocumentTargetRole,
      shouldHandleBacklinkDocumentClick,
      getBacklinkDocumentClickAction,
      getBacklinkDocumentOpenArea,
      resolveBacklinkDocumentOpenArea,
      resolveBacklinkDocumentCtrlLeftClickOpenAreaFromCache,
      getBacklinkDocumentPreClickOpenArea,
      getBacklinkDocumentWndElementFromTarget,
      getBacklinkDocumentWndElementFromProtyle,
      openBlockTab,
      toggleBacklinkDocument,
      setPreClickOpenArea: (nextValue) => {
        preClickOpenArea = nextValue;
      },
      getPreClickOpenArea: () => preClickOpenArea,
      setLastKnownFocusedWndElement: (nextValue) => {
        lastKnownFocusedWndElement = nextValue;
      },
      getLastKnownFocusedWndElement: () => lastKnownFocusedWndElement,
      currentTab: state.currentTab,
      documentRef,
      onOpenContextMenu: handleOpenContextMenu,
    });

    const handleFocusIn = panelOpenActions.handleFocusIn;
    const handleMouseDownCapture = panelOpenActions.handleMouseDownCapture;
    const handleProtyleFocus = (event) => {
      panelOpenActions.handleProtyleFocus(event);
      const protyle = event?.detail?.protyle;
      const focusRefresh = resolveBacklinkPanelFocusRefresh({
        rootId: state.rootId,
        focusBlockId: state.focusBlockId,
        protyle,
      });
      if (focusRefresh.nextFocusBlockId) {
        state.focusBlockId = focusRefresh.nextFocusBlockId;
      }
    };

    documentRef.addEventListener("focusin", handleFocusIn, true);
    documentRef.addEventListener("mousedown", handleMouseDownCapture, true);
    eventBus?.on?.("switch-protyle", handleProtyleFocus);
    eventBus?.on?.("loaded-protyle-static", handleProtyleFocus);
    eventBus?.on?.("click-editorcontent", handleProtyleFocus);
    return () => {
      documentRef.removeEventListener("focusin", handleFocusIn, true);
      documentRef.removeEventListener("mousedown", handleMouseDownCapture, true);
      eventBus?.off?.("switch-protyle", handleProtyleFocus);
      eventBus?.off?.("loaded-protyle-static", handleProtyleFocus);
      eventBus?.off?.("click-editorcontent", handleProtyleFocus);
    };
  }

  const panelOpenActions = createBacklinkPanelOpenActions({
    state,
    getBacklinkDocumentTargetRole,
    shouldHandleBacklinkDocumentClick,
    getBacklinkDocumentClickAction,
    getBacklinkDocumentOpenArea,
    resolveBacklinkDocumentOpenArea,
    resolveBacklinkDocumentCtrlLeftClickOpenAreaFromCache,
    getBacklinkDocumentPreClickOpenArea,
    getBacklinkDocumentWndElementFromTarget,
    getBacklinkDocumentWndElementFromProtyle,
    openBlockTab,
    toggleBacklinkDocument,
    setPreClickOpenArea: (nextValue) => {
      preClickOpenArea = nextValue;
    },
    getPreClickOpenArea: () => preClickOpenArea,
    setLastKnownFocusedWndElement: (nextValue) => {
      lastKnownFocusedWndElement = nextValue;
    },
    getLastKnownFocusedWndElement: () => lastKnownFocusedWndElement,
    currentTab: state.currentTab,
    documentRef: document,
    onOpenContextMenu: handleOpenContextMenu,
  });

  function clickBacklinkDocumentLiElement(event) {
    return panelOpenActions.clickBacklinkDocumentLiElement(event);
  }

  function mouseDownBacklinkDocumentLiElement(event) {
    return panelOpenActions.mouseDownBacklinkDocumentLiElement(event);
  }

  const refreshingDocumentIdSet = new Set();

  function contextmenuBacklinkDocumentLiElement(event) {
    return panelOpenActions.contextmenuBacklinkDocumentLiElement(event);
  }

  function expandBacklinkDocument(documentLiElement) {
    const documentId = documentLiElement.getAttribute("data-node-id");
    markBacklinkDocumentExpanded(state.backlinkDocumentFoldMap, documentId);
    documentLiElement.nextElementSibling?.classList.remove("fn__none");
    documentLiElement.classList.remove("backlink-hide");
    documentLiElement
      .querySelector(".b3-list-item__arrow")
      ?.classList.add("b3-list-item__arrow--open");
    const existingEditor = editorRegistry.getEditorByDocumentId(documentId);
    if (!existingEditor && !refreshingDocumentIdSet.has(documentId)) {
      refreshBacklinkDocumentGroupById(documentId);
    }
  }

  function collapseBacklinkDocument(documentLiElement) {
    const documentId = documentLiElement.getAttribute("data-node-id");
    markBacklinkDocumentFoldState(state.backlinkDocumentFoldMap, documentId, true);
    documentLiElement.nextElementSibling?.classList.add("fn__none");
    documentLiElement.classList.add("backlink-hide");
    documentLiElement
      .querySelector(".b3-list-item__arrow")
      ?.classList.remove("b3-list-item__arrow--open");
  }

  function toggleBacklinkDocument(documentLiElement) {
    const documentId = documentLiElement.getAttribute("data-node-id");
    // 以 foldMap 为折叠状态真相源读取（DOM class 仅是投影），
    // 避免「DOM 与 Map 双向同步」协议下两处状态漂移
    const isFolded = state.backlinkDocumentFoldMap.get(documentId) === true;
    if (isFolded) {
      expandBacklinkDocument(documentLiElement);
    } else {
      collapseBacklinkDocument(documentLiElement);
    }
  }

  const panelRenderBindings = createBacklinkPanelRenderBindings({
    state,
    i18n: EnvConfig.ins.i18n,
    renderBacklinkDocumentGroupByHelper,
    updateBacklinkDocumentLiNavigation,
    getBacklinkContextControlState: (documentGroup) => {
      const renderState = getBacklinkDocumentRenderState(
        state.backlinkDocumentViewState,
        documentGroup?.documentId,
      );
      return buildBacklinkContextControlState({
        contextVisibilityLevel: renderState.contextVisibilityLevel,
        activeBacklink: documentGroup?.activeBacklink || null,
        i18n: EnvConfig.ins.i18n,
      });
    },
    syncBacklinkDocumentProtyleState,
    captureBacklinkProtyleState,
    markBacklinkDocumentFoldState,
    removeEditor,
    ProtyleCtor: Protyle,
    app: EnvConfig.ins.app,
    buildBacklinkDocumentRenderOptions,
    getBacklinkDocumentRenderState,
    applyCreatedBacklinkProtyleState,
    emitLoadedProtyleStatic,
    expandBacklinkDocument,
    collapseBacklinkDocument,
    expandAllListItemNode,
    expandBacklinkHeadingMore,
    foldListItemNodeByIdSet,
    defaultExpandedListItemLevel:
      SettingService.ins.SettingConfig.defaultExpandedListItemLevel,
    expandListItemNodeByDepth,
    getElementsBeforeDepth,
    getElementsAtDepth,
    syHasChildListNode,
    hideBlocksOutsideBacklinkSourceWindow,
      isSetEmpty,
    isSetNotEmpty,
    isArrayNotEmpty,
    sanitizeBacklinkKeywords,
    splitKeywordStringToArray,
    highlightElementTextByCss,
    delayedTwiceRefresh,
    addEditor,
    attachBacklinkDocumentGroupRefreshTracking: (editor, documentId) =>
      attachBacklinkDocumentGroupRefreshTracking(editor, documentId),
    detachDocumentGroupRefreshTracking: (documentId) =>
      detachDocumentGroupRefreshTracking(documentId),
    groupBacklinksByDocument,
    batchRenderBacklinkDocumentGroups,
    isArrayEmpty,
    documentRef: document,
    emptyContentText: window?.siyuan?.languages?.emptyContent || "",
    createBacklinkDocumentListItemElement,
    mouseDownBacklinkDocumentLiElement: (event) =>
      mouseDownBacklinkDocumentLiElement(event),
    clickBacklinkDocumentLiElement: (event) =>
      clickBacklinkDocumentLiElement(event),
    contextmenuBacklinkDocumentLiElement: (event) =>
      contextmenuBacklinkDocumentLiElement(event),
    toggleBacklinkDocument,
    navigateBacklinkDocument: (event, direction) =>
      navigateBacklinkDocument(event, direction),
    stepBacklinkDocumentContext: (documentLiElement, direction) =>
      stepBacklinkDocumentContext(documentLiElement, direction),
    navigateBacklinkBreadcrumb: (documentLiElement, blockId) =>
      navigateBacklinkBreadcrumb(documentLiElement, blockId),
    handleTargetBlockClick: (event, blockId, rootId, blockType) =>
      panelOpenActions.handleTargetBlockClick(event, blockId, rootId, blockType),
    onDeleteDocument: (documentGroup, documentLiElement) =>
      handleDeleteDocument(documentGroup, documentLiElement),
    onIngestMaterial: (documentGroup, documentLiElement, eventTarget = null) =>
      handleIngestMaterial(documentGroup, documentLiElement, eventTarget),
    showReferencedTargetBlock: () =>
      Boolean(SettingService.ins.SettingConfig?.showReferencedTargetBlock),
  });

  function renderBacklinkDocumentGroup(
    documentGroup,
    documentLiElement,
    editorElement,
  ) {
    return panelRenderBindings.renderBacklinkDocumentGroup(
      documentGroup,
      documentLiElement,
      editorElement,
    );
  }

  function batchCreateOfficialBacklinkProtyle(
    backlinkDocumentArray,
    backlinkDataArray,
  ) {
    return panelRenderBindings.batchCreateOfficialBacklinkProtyle(
      backlinkDocumentArray,
      backlinkDataArray,
    );
  }

  function clearBacklinkProtyleList() {
    clearBacklinkCardObserver(state.backlinkULElement);
    const editors = getEditors();
    detachAllDocumentGroupRefreshTracking();
    if (isArrayNotEmpty(editors)) {
      editors.forEach((editor) => {
        syncBacklinkDocumentProtyleState(editor, {
          backlinkDocumentFoldMap: state.backlinkDocumentFoldMap,
          backlinkProtyleItemFoldMap: state.backlinkProtyleItemFoldMap,
          backlinkProtyleHeadingExpandMap: state.backlinkProtyleHeadingExpandMap,
          captureBacklinkProtyleState,
          markBacklinkDocumentFoldState,
        });
        safeDestroyProtyle(editor);
      });
    }
    clearEditors();
    // 编辑器登记（数组 + 文档维度 Map）由 editorRegistry 统一清理
    if (state.backlinkULElement) {
      state.backlinkULElement.innerHTML = "";
    }
  }

  const panelInitCoordinator = createBacklinkPanelInitCoordinator({
    state,
    SettingService,
    BacklinkFilterPanelAttributeService,
    buildBacklinkPanelInitStrategy,
    getBacklinkPanelData,
    resolveBacklinkPanelRefreshRootId,
    CacheManager,
    clearBacklinkProtyleList,
    updateRenderData: async (generation = null) => updateRenderData(generation),
    envConfig: EnvConfig.ins,
    dataGeneration,
  });

  const previewRenderCoordinator = createBacklinkPreviewRenderCoordinator({
    state,
    clearBacklinkProtyleList,
    batchCreateOfficialBacklinkProtyle,
    findBacklinkDocumentRenderTargets: (documentId) =>
      findBacklinkDocumentRenderTargets(state.backlinkULElement, documentId),
    renderBacklinkDocumentGroup,
    groupBacklinksByDocument,
  });

  function refreshBacklinkPreview() {
    return previewRenderCoordinator.refreshBacklinkPreview();
  }

  function refreshBacklinkDocumentGroupById(
    documentId,
    {
      documentLiElement = null,
      editorElement = null,
      skipPreviousPreviewStateCapture = false,
    } = {},
  ) {
    if (!documentId || refreshingDocumentIdSet.has(documentId)) {
      return null;
    }
    refreshingDocumentIdSet.add(documentId);
    try {
      return previewRenderCoordinator.refreshBacklinkDocumentGroupById(
        documentId,
        {
          documentLiElement,
          editorElement,
          skipPreviousPreviewStateCapture,
        },
      );
    } finally {
      refreshingDocumentIdSet.delete(documentId);
    }
  }

  async function refreshBacklinkDocumentGroupDataById(
    documentId,
    {
      focusBlockId = null,
    } = {},
  ) {
    if (
      !documentId ||
      !state.backlinkFilterPanelBaseData ||
      !state.queryParams
    ) {
      return null;
    }

    const generation = dataGeneration.next();
    state.focusBlockId = focusBlockId || state.focusBlockId;
    await loadBacklinkPanelBaseData(generation);
    if (!dataGeneration.isCurrent(generation)) {
      return null;
    }
    state.backlinkFilterPanelRenderData = await getBacklinkPanelRenderData(
      state.backlinkFilterPanelBaseData,
      state.queryParams,
    );
    if (!dataGeneration.isCurrent(generation)) {
      return null;
    }
    if (state.backlinkFilterPanelRenderData.rootId !== state.rootId) {
      return null;
    }

    return refreshBacklinkDocumentGroupById(documentId);
  }

  const documentGroupRefreshTracker = createDocumentGroupRefreshTracker({
    state,
    refreshBacklinkDocumentGroupDataById,
  });
  const {
    attachBacklinkDocumentGroupRefreshTracking,
    detachDocumentGroupRefreshTracking,
    detachAllDocumentGroupRefreshTracking,
  } = documentGroupRefreshTracker;

  const panelNavigationActions = createBacklinkPanelNavigationActions({
    state,
    getCyclicBacklinkIndex,
    isArrayEmpty,
    cycleBacklinkDocumentVisibilityLevel,
    markBacklinkDocumentVisibilityLevel,
    getBacklinkDocumentRenderState,
    markBacklinkDocumentFullView,
    expandBacklinkDocument,
    refreshBacklinkDocumentGroupById,
    jumpToBreadcrumbBlockInPreview: navigateToBacklinkBreadcrumbBlock,
  });

  function stepBacklinkDocumentContext(documentLiElement, direction = "next") {
    return panelNavigationActions.stepBacklinkDocumentContext(
      documentLiElement,
      direction,
    );
  }

  const panelBulkActions = createBacklinkPanelBulkActions({
    state,
    expandBacklinkDocument,
    collapseBacklinkDocument,
    expandAllListItemNode,
    collapseAllListItemNode,
    syHasChildListNode,
    markBacklinkDocumentVisibilityLevel,
    refreshBacklinkDocumentGroupById,
    getBacklinkDocumentRenderState,
  });

  function expandAllBacklinkDocument() {
    return panelBulkActions.expandAllBacklinkDocument();
  }

  function expandAllBacklinkListItemNode() {
    return panelBulkActions.expandAllBacklinkListItemNode();
  }

  function collapseAllBacklinkDocument() {
    return panelBulkActions.collapseAllBacklinkDocument();
  }

  function collapseAllBacklinkListItemNode() {
    return panelBulkActions.collapseAllBacklinkListItemNode();
  }

  function setAllBacklinkDocumentContextVisibilityLevel(level) {
    return panelBulkActions.setAllBacklinkDocumentContextVisibilityLevel(level);
  }

  function stepAllBacklinkDocumentContextVisibilityLevel(direction) {
    return panelBulkActions.stepAllBacklinkDocumentContextVisibilityLevel(
      direction,
    );
  }

  async function openDesktopBlockTab(params) {
    if (params.rootId === params.blockId) {
      params.actions = [Constants.CB_GET_FOCUS, Constants.CB_GET_SCROLL];
    }
    const openTarget = getBacklinkDocumentOpenTarget(params.openArea);
    if (openTarget.shouldActivateMainArea) {
      activateBacklinkDocumentMainArea({
        currentTab: state.currentTab,
      });
    }
    const tabOptions = mergeBacklinkDocumentOpenTargetIntoTabOptions({
      app: EnvConfig.ins.app,
      doc: {
        id: params.blockId,
        action: params.actions,
      },
    }, openTarget);
    openTab(/** @type {any} */ (tabOptions));
  }

  /**
   * @param {string} rootId
   * @param {string} blockId
   * @param {any} [options]
   */
  async function openBlockTab(rootId, blockId, options = {}) {
    const isDocument = options.isDocument || !blockId || blockId === rootId;
    const openArea = options.openArea || "focus";

    // 默认或 focus 模式下，如果文档已在编辑器中打开，则直接跳转定位，避免重复开 Tab
    if (openArea === "focus") {
      const navigated = navigateToOpenedDocumentBlock({
        rootId,
        blockId,
        isDocument,
        documentRef: document,
        windowRef: window,
        openTabFn: openTab,
        app: EnvConfig.ins.app,
      });
      if (navigated) {
        return;
      }
    }

    const zoomIn = isDocument ? false : await getBlockIsFolded(blockId);
    const actions = isDocument
      ? [Constants.CB_GET_FOCUS, Constants.CB_GET_SCROLL]
      : getOpenTabActionByZoomIn(zoomIn);

    if (EnvConfig.ins.isMobile) {
      openMobileFileById(EnvConfig.ins.app, blockId, /** @type {any} */ (actions));
      return;
    }

    openDesktopBlockTab({
      zoomIn,
      actions,
      rootId,
      blockId,
      openArea,
    });
  }

  async function loadBacklinkPanelBaseData(generation = null) {
    return panelInitCoordinator.loadBacklinkPanelBaseData(generation);
  }

  async function initBaseData() {
    return panelInitCoordinator.initBaseData();
  }

  const panelDataCoordinator = createBacklinkPanelDataCoordinator({
    state,
    getBacklinkPanelRenderData,
    refreshBacklinkPreview,
    // 渲染数据刷新成功后显式持久化筛选条件（关键词防抖、恢复默认、排序切换、初始化共用此路径）
    onRenderDataUpdated: () => updateLastCriteria(),
    dataGeneration,
  });

  async function updateRenderData(generation = null) {
    return panelDataCoordinator.updateRenderData(generation);
  }

  function navigateBacklinkDocument(event, direction) {
    return panelNavigationActions.navigateBacklinkDocument(event, direction);
  }

  function navigateBacklinkBreadcrumb(documentLiElement, blockId) {
    return panelNavigationActions.navigateBacklinkBreadcrumb(
      documentLiElement,
      blockId,
    );
  }

  function refreshBacklinkPanelToCurrentMainDocument() {
    return panelInitCoordinator.refreshBacklinkPanelToCurrentMainDocument();
  }

  const panelActionHandlers = createBacklinkPanelActionHandlers({
    state,
    BacklinkFilterPanelAttributeService,
    resetBacklinkQueryParameters,
    updateRenderData,
  });

  function resetBacklinkQueryParametersToDefault() {
    return panelActionHandlers.resetBacklinkQueryParametersToDefault();
  }

  function handleBacklinkKeywordInput() {
    return panelActionHandlers.handleBacklinkKeywordInput();
  }

  function syncAllBacklinkTargetSections(showReferencedTargetBlockParam) {
    const isShow =
      typeof showReferencedTargetBlockParam === "boolean"
        ? showReferencedTargetBlockParam
        : Boolean(SettingService.ins.SettingConfig?.showReferencedTargetBlock);

    if (!state.backlinkULElement || !Array.isArray(state.backlinkDocumentGroupArray)) {
      return;
    }

    for (const documentGroup of state.backlinkDocumentGroupArray) {
      if (!documentGroup?.documentId) continue;
      const documentLiElement = state.backlinkULElement.querySelector(
        `.list-item__document-name[data-node-id="${documentGroup.documentId}"]`,
      );
      if (documentLiElement) {
        updateBacklinkTargetSection(
          documentLiElement,
          documentGroup.activeBacklink?.targetBlocks,
          isShow,
          (event, blockId, rootId, blockType) =>
            panelOpenActions.handleTargetBlockClick(event, blockId, rootId, blockType),
          EnvConfig.ins.i18n,
        );
      }
    }
  }

  return {
    updateLastCriteria,
    initEvent,
    destroyEvent() {
      // 使全部在途异步数据流程过期：销毁后任何 pending 的 initBaseData /
      // updateRenderData / 组内刷新都不得再写入状态或重建编辑器
      dataGeneration.invalidate();
      // 清理关键词输入防抖计时器，避免销毁后触发 updateRenderData 重建编辑器
      clearTimeout(state.inputChangeTimeoutId);
      detachAllDocumentGroupRefreshTracking();
      detachULEvents?.();
      detachULEvents = null;
      detachDocumentInteractionTracking?.();
      detachDocumentInteractionTracking = null;
    },
    initBaseData,
    clearBacklinkProtyleList,
    updateRenderData,
    expandAllBacklinkDocument,
    expandAllBacklinkListItemNode,
    collapseAllBacklinkDocument,
    collapseAllBacklinkListItemNode,
    setAllBacklinkDocumentContextVisibilityLevel,
    stepAllBacklinkDocumentContextVisibilityLevel,
    resetBacklinkQueryParametersToDefault,
    refreshBacklinkPanelToCurrentMainDocument,
    handleBacklinkKeywordInput,
    syncAllBacklinkTargetSections,
  };
}
