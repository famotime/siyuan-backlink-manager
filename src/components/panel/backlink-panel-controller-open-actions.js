/** @param {any} [options] */
export function createBacklinkPanelOpenActions({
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
  setPreClickOpenArea,
  getPreClickOpenArea,
  setLastKnownFocusedWndElement,
  getLastKnownFocusedWndElement,
  currentTab,
  documentRef = globalThis.document,
  onOpenContextMenu = null,
} = {}) {
  function updateFocusedWndCache(wndElement) {
    if (!wndElement) {
      return;
    }
    setLastKnownFocusedWndElement(wndElement);
  }

  function handleFocusIn(event) {
    updateFocusedWndCache(
      getBacklinkDocumentWndElementFromTarget(event.target, event),
    );
  }

  function handleMouseDownCapture(event) {
    const targetRole = getBacklinkDocumentTargetRole(event.target);
    const isBacklinkTitleCtrlLeftClick =
      event.button === 0 &&
      event.ctrlKey &&
      targetRole === "title" &&
      state.backlinkULElement?.contains?.(event.target);
    if (isBacklinkTitleCtrlLeftClick) {
      return;
    }

    // 反链标题以外的 mousedown 会清掉残留的点击意图（preClickOpenArea）。
    // 闩锁协议为「mousedown 设置 → click 消费」，若 mousedown 后 click 被打断
    // （如拖拽），残留的 "right"/"main" 会影响下一次无关点击的打开窗格；
    // 在任何非标题 mousedown 时先行复位即可关闭该窗口。
    if (
      targetRole !== "title" ||
      !state.backlinkULElement?.contains?.(event.target)
    ) {
      setPreClickOpenArea("focus");
    }

    updateFocusedWndCache(
      getBacklinkDocumentWndElementFromTarget(event.target, event),
    );
  }

  function handleProtyleFocus(event) {
    const protyle = event?.detail?.protyle;
    updateFocusedWndCache(getBacklinkDocumentWndElementFromProtyle(protyle));
  }

  function clickBacklinkDocumentLiElement(event) {
    const target = event.currentTarget;
    const targetRole = getBacklinkDocumentTargetRole(event.target);
    if (!shouldHandleBacklinkDocumentClick({ targetRole })) {
      return;
    }
    const action = getBacklinkDocumentClickAction({
      ctrlKey: event.ctrlKey,
      targetRole,
    });

    if (action === "open-block") {
      const requestedOpenArea = getBacklinkDocumentOpenArea({
        trigger: "click",
        ctrlKey: event.ctrlKey,
        targetRole,
      });
      const resolvedOpenArea = resolveBacklinkDocumentOpenArea(
        requestedOpenArea,
        getPreClickOpenArea(),
      );
      openBlockTab(
        target.getAttribute("data-node-id"),
        target.getAttribute("data-backlink-block-id"),
        {
          openArea: resolvedOpenArea,
        },
      );
      setPreClickOpenArea("focus");
      return;
    }

    if (action === "toggle-fold") {
      toggleBacklinkDocument(target);
    }
  }

  function mouseDownBacklinkDocumentLiElement(event) {
    const targetRole = getBacklinkDocumentTargetRole(event.target);
    if (event.button !== 0 || targetRole !== "title") {
      return;
    }

    const currentWndElement = currentTab?.tab?.parent?.element ||
      currentTab?.parent?.element ||
      null;
    setPreClickOpenArea(
      event.ctrlKey
        ? resolveBacklinkDocumentCtrlLeftClickOpenAreaFromCache({
            currentWndElement,
            cachedFocusedWndElement: getLastKnownFocusedWndElement(),
            documentRef,
          })
        : getBacklinkDocumentPreClickOpenArea({
            currentTab,
            documentRef,
          }),
    );
  }

  function contextmenuBacklinkDocumentLiElement(event) {
    const target = event.currentTarget;
    const targetRole = getBacklinkDocumentTargetRole(event.target);
    if (onOpenContextMenu && (targetRole === "title" || targetRole === "other")) {
      event.preventDefault();
      event.stopPropagation();
      const docId = target.getAttribute("data-node-id");
      const backlinkBlockId = target.getAttribute("data-backlink-block-id");
      onOpenContextMenu({
        event,
        documentId: docId,
        backlinkBlockId,
        target,
      });
      return;
    }
    const openArea = getBacklinkDocumentOpenArea({
      trigger: "contextmenu",
      ctrlKey: event.ctrlKey,
      targetRole,
    });
    if (!openArea) {
      return;
    }
    event.preventDefault();
    openBlockTab(
      target.getAttribute("data-node-id"),
      target.getAttribute("data-backlink-block-id"),
      { openArea },
    );
    setPreClickOpenArea("focus");
  }

  function handleTargetBlockClick(
    event,
    targetBlockId,
    targetRootId,
    targetType = "",
  ) {
    if (!targetBlockId && !targetRootId) {
      return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const rootId = targetRootId || state.rootId;
    const isDocument =
      targetType === "d" || !targetBlockId || targetBlockId === rootId;
    const blockId = isDocument ? rootId : targetBlockId;
    const isRightClick = event?.button === 2;
    const isCtrlClick = Boolean(event?.ctrlKey);
    const requestedOpenArea = (isRightClick || isCtrlClick) ? "right" : "focus";
    const resolvedOpenArea = resolveBacklinkDocumentOpenArea(
      requestedOpenArea,
      getPreClickOpenArea(),
    );

    openBlockTab(rootId, blockId, {
      openArea: resolvedOpenArea,
      isDocument,
    });
    setPreClickOpenArea("focus");
  }

  return {
    handleFocusIn,
    handleMouseDownCapture,
    handleProtyleFocus,
    clickBacklinkDocumentLiElement,
    mouseDownBacklinkDocumentLiElement,
    contextmenuBacklinkDocumentLiElement,
    handleTargetBlockClick,
  };
}
