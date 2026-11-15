import test from "node:test";
import assert from "node:assert/strict";
import {
  canDeleteDocument,
  buildDeleteDocumentConfirmMessage,
  performOptimisticDocumentRemoval,
  requestDeleteSourceDocument,
} from "../src/components/panel/backlink-document-deletion.js";
import {
  getBacklinkDocumentTargetRole,
  shouldHandleBacklinkDocumentClick,
} from "../src/components/panel/backlink-document-interaction.js";
import {
  buildBacklinkDocumentListItemHtml,
  createBacklinkDocumentListItemElement,
} from "../src/components/panel/backlink-document-row.js";
import { createBacklinkPanelOpenActions } from "../src/components/panel/backlink-panel-controller-open-actions.js";

test("canDeleteDocument blocks empty id and current main document", () => {
  assert.deepEqual(canDeleteDocument({ documentId: "", currentRootId: "doc-1" }), {
    allowed: false,
    reason: "INVALID_ID",
  });

  assert.deepEqual(canDeleteDocument({ documentId: "doc-1", currentRootId: "doc-1" }), {
    allowed: false,
    reason: "CURRENT_DOC_BLOCKED",
  });

  assert.deepEqual(canDeleteDocument({ documentId: "doc-2", currentRootId: "doc-1" }), {
    allowed: true,
    reason: "OK",
  });
});

test("buildDeleteDocumentConfirmMessage generates appropriate confirmation text with and without subfiles", () => {
  const i18n = {
    deleteDocConfirmTip: "确认删除文档「${x}」？可在回收站恢复。",
    deleteDocWithSubFilesTip: "文档「${x}」包含 ${y} 个子文档，将一并删除！",
  };

  const normalMsg = buildDeleteDocumentConfirmMessage({
    documentName: "测试笔记",
    subFileCount: 0,
    i18n,
  });
  assert.equal(normalMsg, "确认删除文档「测试笔记」？可在回收站恢复。");

  const subFileMsg = buildDeleteDocumentConfirmMessage({
    documentName: "项目归档",
    subFileCount: 5,
    i18n,
  });
  assert.equal(subFileMsg, "文档「项目归档」包含 5 个子文档，将一并删除！");
});

test("performOptimisticDocumentRemoval destroys editor, removes card from DOM, and updates state", () => {
  let destroyed = false;
  let removedEditor = null;
  let detachedDocId = null;
  let cardRemoved = false;

  const mockEditor = {
    destroy() {
      destroyed = true;
    },
  };

  const editorRegistry = {
    getEditorByDocumentId(id) {
      return id === "doc-to-delete" ? mockEditor : null;
    },
    removeEditor(editor) {
      removedEditor = editor;
    },
  };

  const cardElement = {
    remove() {
      cardRemoved = true;
    },
  };

  const docItemElement = {
    getAttribute(name) {
      return name === "data-node-id" ? "doc-to-delete" : null;
    },
    closest(selector) {
      return selector === ".backlink-card" ? cardElement : null;
    },
  };

  const backlinkULElement = {
    querySelector(selector) {
      if (selector === '[data-node-id="doc-to-delete"]') {
        return docItemElement;
      }
      return null;
    },
  };

  const state = {
    backlinkULElement,
    backlinkDocumentGroupArray: [
      { documentId: "doc-to-delete" },
      { documentId: "doc-keep" },
    ],
    backlinkFilterPanelRenderData: {
      backlinkDocumentCount: 2,
      backlinkDocumentArray: [
        { id: "doc-to-delete" },
        { id: "doc-keep" },
      ],
      backlinkDataArray: [
        { backlinkBlock: { root_id: "doc-to-delete", id: "b-1" } },
        { backlinkBlock: { root_id: "doc-keep", id: "b-2" } },
      ],
    },
    backlinkFilterPanelBaseData: {
      backlinkDocumentCount: 2,
      backlinkDocumentArray: [
        { id: "doc-to-delete" },
        { id: "doc-keep" },
      ],
      backlinkDataArray: [
        { backlinkBlock: { root_id: "doc-to-delete", id: "b-1" } },
        { backlinkBlock: { root_id: "doc-keep", id: "b-2" } },
      ],
    },
  };

  performOptimisticDocumentRemoval({
    state,
    documentId: "doc-to-delete",
    editorRegistry,
    detachDocumentGroupRefreshTracking: (id) => {
      detachedDocId = id;
    },
    backlinkULElement,
  });

  assert.equal(destroyed, true);
  assert.equal(removedEditor, mockEditor);
  assert.equal(detachedDocId, "doc-to-delete");
  assert.equal(cardRemoved, true);

  assert.equal(state.backlinkDocumentGroupArray.length, 1);
  assert.equal(state.backlinkDocumentGroupArray[0].documentId, "doc-keep");

  assert.equal(state.backlinkFilterPanelRenderData.backlinkDocumentCount, 1);
  assert.equal(state.backlinkFilterPanelRenderData.backlinkDocumentArray.length, 1);
  assert.equal(state.backlinkFilterPanelRenderData.backlinkDocumentArray[0].id, "doc-keep");
  assert.equal(state.backlinkFilterPanelRenderData.backlinkDataArray.length, 1);
  assert.equal(state.backlinkFilterPanelRenderData.backlinkDataArray[0].backlinkBlock.id, "b-2");

  assert.equal(state.backlinkFilterPanelBaseData.backlinkDocumentCount, 1);
  assert.equal(state.backlinkFilterPanelBaseData.backlinkDocumentArray.length, 1);
});

test("requestDeleteSourceDocument blocks deleting the current main document", async () => {
  let showMessageCalled = false;
  let removeDocCalled = false;

  const result = await requestDeleteSourceDocument({
    documentId: "doc-main",
    documentName: "当前主文档",
    currentRootId: "doc-main",
    showMessageFn: (msg, timeout, type) => {
      showMessageCalled = true;
      assert.equal(type, "error");
    },
    removeDocByIDFn: async () => {
      removeDocCalled = true;
    },
  });

  assert.equal(result, false);
  assert.equal(showMessageCalled, true);
  assert.equal(removeDocCalled, false);
});

test("requestDeleteSourceDocument calls confirm dialog and executes deletion on confirmation", async () => {
  let confirmDialogShown = false;
  let removeDocId = null;
  let removalSuccessCalled = false;
  let successMsgShown = false;

  const result = await requestDeleteSourceDocument({
    documentId: "doc-sub",
    documentName: "来源文档",
    currentRootId: "doc-main",
    getDocInfoFn: async (id) => ({ subFileCount: 2 }),
    confirmFn: (title, message, onConfirm) => {
      confirmDialogShown = true;
      assert.match(message, /2 个子文档/);
      onConfirm();
    },
    removeDocByIDFn: async (id) => {
      removeDocId = id;
      return { code: 0 };
    },
    showMessageFn: (msg, timeout, type) => {
      if (type === "info") {
        successMsgShown = true;
      }
    },
    onRemovalSuccess: () => {
      removalSuccessCalled = true;
    },
  });

  assert.equal(result, true);
  assert.equal(confirmDialogShown, true);
  assert.equal(removeDocId, "doc-sub");
  assert.equal(removalSuccessCalled, true);
  assert.equal(successMsgShown, true);
});

test("buildBacklinkDocumentListItemHtml contains delete action icon and matches interaction targets", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: "测试文档",
    progressText: "1 / 1",
    i18n: { deleteDocAria: "删除来源文档" },
  });

  assert.match(html, /backlink-action-delete/);
  assert.match(html, /#iconBlTrash/);
  assert.match(html, /aria-label="删除来源文档"/);
});

test("getBacklinkDocumentTargetRole identifies delete action button and shouldHandleBacklinkDocumentClick bypasses it", () => {
  const deleteBtn = {
    classList: {
      contains(cls) {
        return cls === "backlink-action-delete";
      },
    },
    closest(selector) {
      return selector === ".backlink-action-delete" ? this : null;
    },
  };

  assert.equal(getBacklinkDocumentTargetRole(deleteBtn), "delete");
  assert.equal(shouldHandleBacklinkDocumentClick({ targetRole: "delete" }), false);
});

test("createBacklinkDocumentListItemElement binds onDeleteDocument callback to delete button", () => {
  let deleteCallbackInvoked = false;
  const listeners = new Map();

  const mockDeleteBtn = {
    addEventListener(event, fn) {
      listeners.set(`delete:${event}`, fn);
    },
  };

  const mockToggleBtn = {
    addEventListener() {},
  };

  const mockElement = {
    classList: { add() {} },
    setAttribute() {},
    addEventListener() {},
    querySelector(selector) {
      if (selector === ".backlink-action-delete") {
        return mockDeleteBtn;
      }
      if (selector === ".b3-list-item__toggle") {
        return mockToggleBtn;
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  const documentRef = {
    createElement() {
      return mockElement;
    },
  };

  const documentGroup = {
    documentId: "doc-100",
    documentName: "文档100",
    progressText: "1 / 1",
    activeBacklink: {
      backlinkBlock: { id: "block-100" },
    },
  };

  createBacklinkDocumentListItemElement({
    documentGroup,
    documentRef,
    onDeleteDocument: (group, element) => {
      deleteCallbackInvoked = true;
      assert.equal(group.documentId, "doc-100");
      assert.equal(element, mockElement);
    },
  });

  const deleteClickListener = listeners.get("delete:click");
  assert.equal(typeof deleteClickListener, "function");

  let stopPropagationCalled = false;
  let preventDefaultCalled = false;
  deleteClickListener({
    stopPropagation() {
      stopPropagationCalled = true;
    },
    preventDefault() {
      preventDefaultCalled = true;
    },
  });

  assert.equal(deleteCallbackInvoked, true);
  assert.equal(stopPropagationCalled, true);
  assert.equal(preventDefaultCalled, true);
});

test("createBacklinkPanelOpenActions contextmenu prioritizes onOpenContextMenu", () => {
  let contextMenuOptions = null;

  const actions = createBacklinkPanelOpenActions({
    state: {},
    getBacklinkDocumentTargetRole: () => "title",
    getBacklinkDocumentOpenArea: () => "right",
    openBlockTab: () => {},
    setPreClickOpenArea: () => {},
    onOpenContextMenu: (opts) => {
      contextMenuOptions = opts;
    },
  });

  let preventDefaultCalled = false;
  let stopPropagationCalled = false;
  const mockTarget = {
    getAttribute(name) {
      if (name === "data-node-id") return "doc-test";
      if (name === "data-backlink-block-id") return "blk-test";
      return null;
    },
  };

  actions.contextmenuBacklinkDocumentLiElement({
    currentTarget: mockTarget,
    target: {},
    preventDefault() {
      preventDefaultCalled = true;
    },
    stopPropagation() {
      stopPropagationCalled = true;
    },
  });

  assert.equal(preventDefaultCalled, true);
  assert.equal(stopPropagationCalled, true);
  assert.equal(contextMenuOptions?.documentId, "doc-test");
  assert.equal(contextMenuOptions?.backlinkBlockId, "blk-test");
});
