/** @param {any} [options] */
export function createBacklinkPanelRenderBindings({
  state,
  i18n = {},
  renderBacklinkDocumentGroupByHelper,
  updateBacklinkDocumentLiNavigation,
  getBacklinkContextControlState,
  syncBacklinkDocumentProtyleState,
  captureBacklinkProtyleState,
  markBacklinkDocumentFoldState,
  removeEditor,
  ProtyleCtor,
  app,
  buildBacklinkDocumentRenderOptions,
  getBacklinkDocumentRenderState,
  applyCreatedBacklinkProtyleState,
  emitLoadedProtyleStatic,
  expandBacklinkDocument,
  collapseBacklinkDocument,
  expandAllListItemNode,
  expandBacklinkHeadingMore,
  foldListItemNodeByIdSet,
  defaultExpandedListItemLevel,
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
  attachBacklinkDocumentGroupRefreshTracking,
  detachDocumentGroupRefreshTracking,
  groupBacklinksByDocument,
  batchRenderBacklinkDocumentGroups,
  isArrayEmpty,
  documentRef,
  emptyContentText,
  createBacklinkDocumentListItemElement,
  mouseDownBacklinkDocumentLiElement,
  clickBacklinkDocumentLiElement,
  contextmenuBacklinkDocumentLiElement,
  toggleBacklinkDocument,
  navigateBacklinkDocument,
  stepBacklinkDocumentContext,
  navigateBacklinkBreadcrumb,
  handleTargetBlockClick,
  onDeleteDocument = null,
  onIngestMaterial = null,
  showReferencedTargetBlock = () => false,
} = {}) {
  /**
   * @param {any} documentGroup
   * @param {any} documentLiElement
   * @param {any} editorElement
   * @param {any} [options]
   */
  function renderBacklinkDocumentGroup(
    documentGroup,
    documentLiElement,
    editorElement,
    { skipPreviousPreviewStateCapture = false } = {},
  ) {
    const documentId = documentGroup?.documentId;
    if (documentId) {
      detachDocumentGroupRefreshTracking(documentId);
    }

    const isShowTargetBlock =
      typeof showReferencedTargetBlock === "function"
        ? showReferencedTargetBlock()
        : Boolean(showReferencedTargetBlock);

    const editor = renderBacklinkDocumentGroupByHelper({
      documentGroup,
      documentLiElement,
      editorElement,
      skipPreviousPreviewStateCapture,
      backlinkDocumentEditorMap: state.backlinkDocumentEditorMap,
      backlinkDocumentViewState: state.backlinkDocumentViewState,
      deps: {
        backlinkDocumentFoldMap: state.backlinkDocumentFoldMap,
        updateBacklinkDocumentLiNavigation: (documentLiElementArg, documentGroupArg) =>
          updateBacklinkDocumentLiNavigation(
            documentLiElementArg,
            documentGroupArg,
            getBacklinkContextControlState(documentGroupArg),
            {
              showReferencedTargetBlock: isShowTargetBlock,
              onTargetBlockClick: handleTargetBlockClick,
              i18n,
            },
          ),
        syncBacklinkDocumentProtyleState: (editorArg) =>
          syncBacklinkDocumentProtyleState(editorArg, {
            backlinkDocumentFoldMap: state.backlinkDocumentFoldMap,
            backlinkProtyleItemFoldMap: state.backlinkProtyleItemFoldMap,
            backlinkProtyleHeadingExpandMap:
              state.backlinkProtyleHeadingExpandMap,
            captureBacklinkProtyleState,
            markBacklinkDocumentFoldState,
          }),
        removeEditor,
        ProtyleCtor,
        app,
        buildBacklinkDocumentRenderOptions,
        getBacklinkDocumentRenderState,
        applyCreatedBacklinkProtyleState: ({
          backlinkData,
          documentLiElement: documentLiElementArg,
          protyle,
          contextVisibilityLevel,
          showFullDocument,
        }) =>
          applyCreatedBacklinkProtyleState({
            backlinkData,
            documentLiElement: documentLiElementArg,
            protyle,
            contextVisibilityLevel,
            showFullDocument,
            deps: {
              emitLoadedProtyleStatic,
              getBacklinkDocumentRenderState,
              backlinkDocumentViewState: state.backlinkDocumentViewState,
              expandBacklinkDocument,
              collapseBacklinkDocument,
              expandAllListItemNode,
              expandBacklinkHeadingMore,
              backlinkProtyleItemFoldMap: state.backlinkProtyleItemFoldMap,
              foldListItemNodeByIdSet,
              defaultExpandedListItemLevel,
              expandListItemNodeByDepth,
              getElementsBeforeDepth,
              getElementsAtDepth,
              syHasChildListNode,
              backlinkProtyleHeadingExpandMap:
                state.backlinkProtyleHeadingExpandMap,
              hideBlocksOutsideBacklinkSourceWindow,
                          queryParams: state.queryParams,
              isSetEmpty,
              isSetNotEmpty,
              isArrayNotEmpty,
              sanitizeBacklinkKeywords,
              splitKeywordStringToArray,
              highlightElementTextByCss,
              delayedTwiceRefresh,
            },
          }),
        addEditor,
      },
    });
    if (documentId) {
      attachBacklinkDocumentGroupRefreshTracking(editor, documentId);
    }
    return editor;
  }

  function batchCreateOfficialBacklinkProtyle(
    backlinkDocumentArray,
    backlinkDataArray,
  ) {
    const isShowTargetBlock =
      typeof showReferencedTargetBlock === "function"
        ? showReferencedTargetBlock()
        : Boolean(showReferencedTargetBlock);

    state.backlinkDocumentGroupArray = batchRenderBacklinkDocumentGroups({
      backlinkDocumentArray,
      backlinkDataArray,
      backlinkDocumentActiveIndexMap: state.backlinkDocumentActiveIndexMap,
      backlinkULElement: state.backlinkULElement,
      deps: {
        groupBacklinksByDocument,
        isArrayEmpty,
        documentRef,
        emptyContentText,
        backlinkDocumentFoldMap: state.backlinkDocumentFoldMap,
        createDocumentListItemElement: (documentGroup, wrapper) =>
          createBacklinkDocumentListItemElement({
            documentGroup,
            i18n,
            contextControlState: getBacklinkContextControlState(documentGroup),
            showReferencedTargetBlock: isShowTargetBlock,
            parentElement: wrapper || state.backlinkULElement,
            documentRef,
            onMouseDown: mouseDownBacklinkDocumentLiElement,
            onDocumentClick: clickBacklinkDocumentLiElement,
            onContextMenu: contextmenuBacklinkDocumentLiElement,
            onToggle: toggleBacklinkDocument,
            onNavigate: navigateBacklinkDocument,
            onStepContextLevel: stepBacklinkDocumentContext,
            onBreadcrumbNavigate: navigateBacklinkBreadcrumb,
            onTargetBlockClick: handleTargetBlockClick,
            onDeleteDocument,
            onIngestMaterial,
          }),
        renderDocumentGroup: renderBacklinkDocumentGroup,
      },
    });
  }

  return {
    renderBacklinkDocumentGroup,
    batchCreateOfficialBacklinkProtyle,
  };
}
