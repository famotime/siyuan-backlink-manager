export function createEditorRegistry(state) {
  function getEditors() {
    if (state.currentTab) {
      if (!Array.isArray(state.currentTab.editors)) {
        state.currentTab.editors = [];
      }
      return state.currentTab.editors;
    }
    return state.defalutEditors;
  }

  // 编辑器统一登记：数组（宿主维度）与 Map（文档维度）都只经由本 registry 写入，
  // 避免「三套登记簿并行、手动多点清理」的漂移风险
  function addEditor(editor, documentId = null) {
    const editors = getEditors();
    editors.push(editor);
    if (documentId && state.backlinkDocumentEditorMap) {
      state.backlinkDocumentEditorMap.set(documentId, editor);
    }
  }

  function removeEditor(editor) {
    const editors = getEditors();
    const editorIndex = editors.indexOf(editor);
    if (editorIndex >= 0) {
      editors.splice(editorIndex, 1);
    }
    if (state.backlinkDocumentEditorMap) {
      for (const [documentId, registeredEditor] of state.backlinkDocumentEditorMap.entries()) {
        if (registeredEditor === editor) {
          state.backlinkDocumentEditorMap.delete(documentId);
        }
      }
    }
  }

  function getEditorByDocumentId(documentId) {
    if (!documentId || !state.backlinkDocumentEditorMap) {
      return null;
    }
    return state.backlinkDocumentEditorMap.get(documentId) ?? null;
  }

  function clearEditors() {
    if (state.currentTab) {
      state.currentTab.editors = [];
    }
    state.defalutEditors = [];
    state.backlinkDocumentEditorMap?.clear?.();
  }

  return {
    getEditors,
    addEditor,
    removeEditor,
    getEditorByDocumentId,
    clearEditors,
  };
}

export function createDocumentGroupRefreshTracker({
  state,
  refreshBacklinkDocumentGroupDataById,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
} = {}) {
  const detachDocumentGroupRefreshTrackingMap = new Map();
  const backlinkDocumentGroupRefreshTimeoutMap = new Map();

  function clearBacklinkDocumentGroupRefreshTimeout(documentId) {
    const timeoutId = backlinkDocumentGroupRefreshTimeoutMap.get(documentId);
    if (timeoutId) {
      clearTimeoutImpl(timeoutId);
      backlinkDocumentGroupRefreshTimeoutMap.delete(documentId);
    }
  }

  function scheduleBacklinkDocumentGroupRefresh(
    documentId,
    delay = 0,
    {
      focusBlockId = null,
    } = {},
  ) {
    if (!documentId) {
      return;
    }

    clearBacklinkDocumentGroupRefreshTimeout(documentId);
    const timeoutId = setTimeoutImpl(() => {
      backlinkDocumentGroupRefreshTimeoutMap.delete(documentId);
      refreshBacklinkDocumentGroupDataById(documentId, { focusBlockId });
    }, delay);
    backlinkDocumentGroupRefreshTimeoutMap.set(documentId, timeoutId);
  }

  function detachDocumentGroupRefreshTracking(documentId) {
    detachDocumentGroupRefreshTrackingMap.get(documentId)?.();
  }

  function detachAllDocumentGroupRefreshTracking() {
    for (const documentId of detachDocumentGroupRefreshTrackingMap.keys()) {
      detachDocumentGroupRefreshTracking(documentId);
    }
  }

  function attachBacklinkDocumentGroupRefreshTracking(editor, documentId) {
    if (!editor?.protyle?.contentElement || !documentId) {
      return () => {};
    }

    detachDocumentGroupRefreshTracking(documentId);

    const contentElement = editor.protyle.contentElement;
    const handleFocusOut = () => {
      const focusBlockId = editor?.protyle?.block?.id || state.focusBlockId;
      scheduleBacklinkDocumentGroupRefresh(documentId, 80, { focusBlockId });
    };
    const handleDrop = () => {
      const focusBlockId = editor?.protyle?.block?.id || state.focusBlockId;
      scheduleBacklinkDocumentGroupRefresh(documentId, 0, { focusBlockId });
    };

    contentElement.addEventListener("focusout", handleFocusOut);
    contentElement.addEventListener("drop", handleDrop);

    const detach = () => {
      clearBacklinkDocumentGroupRefreshTimeout(documentId);
      contentElement.removeEventListener("focusout", handleFocusOut);
      contentElement.removeEventListener("drop", handleDrop);
      detachDocumentGroupRefreshTrackingMap.delete(documentId);
    };

    detachDocumentGroupRefreshTrackingMap.set(documentId, detach);
    return detach;
  }

  return {
    attachBacklinkDocumentGroupRefreshTracking,
    scheduleBacklinkDocumentGroupRefresh,
    clearBacklinkDocumentGroupRefreshTimeout,
    detachDocumentGroupRefreshTracking,
    detachAllDocumentGroupRefreshTracking,
  };
}
