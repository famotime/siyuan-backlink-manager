/**
 * 反链来源文档删除协调逻辑。
 * 提供自引用安全校验、子文档预警提示文案组装、乐观更新清理与删除流程协调。
 */

export function canDeleteDocument({ documentId = "", currentRootId = "" } = {}) {
  if (!documentId) {
    return {
      allowed: false,
      reason: "INVALID_ID",
    };
  }

  if (currentRootId && documentId === currentRootId) {
    return {
      allowed: false,
      reason: "CURRENT_DOC_BLOCKED",
    };
  }

  return {
    allowed: true,
    reason: "OK",
  };
}

/**
 * @param {any} [options]
 */
export function buildDeleteDocumentConfirmMessage({
  documentName = "",
  subFileCount = 0,
  i18n = {},
} = {}) {
  const safeDocName = documentName || i18n?.docTitleFallback || "文档";

  if (Number(subFileCount) > 0) {
    const template =
      i18n?.deleteDocWithSubFilesTip ||
      "确认删除文档「${x}」吗？该文档下包含 ${y} 个子文档，将一并删除！";
    return template
      .replace("${x}", safeDocName)
      .replace("${y}", String(subFileCount));
  }

  const template =
    i18n?.deleteDocConfirmTip ||
    "确认删除文档「${x}」吗？删除后可在思源回收站（历史记录）中恢复。";
  return template.replace("${x}", safeDocName);
}

/**
 * @param {any} [options]
 */
export function performOptimisticDocumentRemoval({
  state,
  documentId,
  editorRegistry = null,
  detachDocumentGroupRefreshTracking = null,
  backlinkULElement = null,
} = {}) {
  if (!documentId) {
    return;
  }

  // 1. 销毁并注销该文档下的 Protyle 实例
  const editor = editorRegistry?.getEditorByDocumentId?.(documentId);
  if (editor) {
    try {
      editor.destroy?.();
    } catch (_) {}
    editorRegistry?.removeEditor?.(editor);
  }
  detachDocumentGroupRefreshTracking?.(documentId);

  // 2. 从 DOM 中移除该文档卡片（li.backlink-card）
  const container = backlinkULElement || state?.backlinkULElement;
  const docItem = container?.querySelector?.(`[data-node-id="${documentId}"]`);
  const cardElement = docItem?.closest?.(".backlink-card") || docItem;
  if (cardElement && typeof cardElement.remove === "function") {
    cardElement.remove();
  }

  // 3. 更新内存中的文档分组列表
  if (Array.isArray(state?.backlinkDocumentGroupArray)) {
    state.backlinkDocumentGroupArray = state.backlinkDocumentGroupArray.filter(
      (group) => group?.documentId !== documentId,
    );
  }

  // 4. 更新渲染数据（扣减反链块与文档计数）
  if (state?.backlinkFilterPanelRenderData) {
    const renderData = { ...state.backlinkFilterPanelRenderData };
    if (Array.isArray(renderData.backlinkDataArray)) {
      renderData.backlinkDataArray = renderData.backlinkDataArray.filter(
        (item) => item?.backlinkBlock?.root_id !== documentId,
      );
    }
    if (Array.isArray(renderData.backlinkDocumentArray)) {
      renderData.backlinkDocumentArray = renderData.backlinkDocumentArray.filter(
        (doc) => doc?.id !== documentId,
      );
    }
    renderData.backlinkDocumentCount = renderData.backlinkDocumentArray.length;
    state.backlinkFilterPanelRenderData = renderData;
  }

  // 5. 同步更新基础数据缓存，避免同次会话二次筛选时死灰复现
  if (state?.backlinkFilterPanelBaseData) {
    const baseData = { ...state.backlinkFilterPanelBaseData };
    if (Array.isArray(baseData.backlinkDataArray)) {
      baseData.backlinkDataArray = baseData.backlinkDataArray.filter(
        (item) => item?.backlinkBlock?.root_id !== documentId,
      );
    }
    if (Array.isArray(baseData.backlinkDocumentArray)) {
      baseData.backlinkDocumentArray = baseData.backlinkDocumentArray.filter(
        (doc) => doc?.id !== documentId,
      );
    }
    baseData.backlinkDocumentCount = baseData.backlinkDocumentArray.length;
    state.backlinkFilterPanelBaseData = baseData;
  }
}

/**
 * @param {any} [options]
 */
export async function requestDeleteSourceDocument({
  documentId = "",
  documentName = "",
  currentRootId = "",
  i18n = {},
  getDocInfoFn = null,
  removeDocByIDFn = null,
  confirmFn = null,
  showMessageFn = null,
  onRemovalSuccess = null,
} = {}) {
  const checkResult = canDeleteDocument({ documentId, currentRootId });
  if (!checkResult.allowed) {
    if (checkResult.reason === "CURRENT_DOC_BLOCKED") {
      const blockedTip =
        i18n?.deleteDocCurrentDocBlocked ||
        "无法在反链面板中删除当前正在浏览的文档";
      showMessageFn?.(blockedTip, 6000, "error");
    }
    return false;
  }

  let subFileCount = 0;
  if (typeof getDocInfoFn === "function") {
    try {
      const docInfo = await getDocInfoFn(documentId);
      if (docInfo && typeof docInfo.subFileCount === "number") {
        subFileCount = docInfo.subFileCount;
      }
    } catch (_) {
      // 容错降级，不阻断正常删除流程
    }
  }

  const confirmTitle = i18n?.deleteDocConfirmTitle || "确认删除文档";
  const confirmMessage = buildDeleteDocumentConfirmMessage({
    documentName,
    subFileCount,
    i18n,
  });

  const executeDelete = async () => {
    try {
      if (typeof removeDocByIDFn === "function") {
        await removeDocByIDFn(documentId);
      }
      onRemovalSuccess?.();
      const safeName = documentName || i18n?.docTitleFallback || "文档";
      const successTip = (i18n?.deleteDocSuccess || "文档「${x}」已删除").replace(
        "${x}",
        safeName,
      );
      showMessageFn?.(successTip, 3000, "info");
      return true;
    } catch (err) {
      const failTip = (i18n?.deleteDocFailed || "删除文档失败: ${x}").replace(
        "${x}",
        err?.message || String(err),
      );
      showMessageFn?.(failTip, 6000, "error");
      return false;
    }
  };

  if (typeof confirmFn === "function") {
    confirmFn(confirmTitle, confirmMessage, () => {
      void executeDelete();
    });
    return true;
  }

  // 无弹窗环境（如单元测试自动化场景直接执行）
  return await executeDelete();
}
