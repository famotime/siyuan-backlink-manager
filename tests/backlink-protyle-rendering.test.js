import test from "node:test";
import assert from "node:assert/strict";

import {
  applyCreatedBacklinkProtyleState,
  batchRenderBacklinkDocumentGroups,
  clearBacklinkCardObserver,
  findScrollContainer,
  isElementInViewport,
  renderBacklinkDocumentGroup,
  safeDestroyProtyle,
  syncBacklinkDocumentProtyleState,
} from "../src/components/panel/backlink-protyle-rendering.js";
import { makeApplyCreatedProtyleDeps } from "./helpers/deps-factories.js";
import { isArrayEmpty } from "./helpers/predicates.js";

test("syncBacklinkDocumentProtyleState stores folded items and heading expansion", () => {
  const backlinkDocumentFoldMap = new Map();
  const backlinkProtyleItemFoldMap = new Map();
  const backlinkProtyleHeadingExpandMap = new Map();

  syncBacklinkDocumentProtyleState(
    { id: "editor-a" },
    {
      backlinkDocumentFoldMap,
      backlinkProtyleItemFoldMap,
      backlinkProtyleHeadingExpandMap,
      captureBacklinkProtyleState: () => ({
        backlinkBlockId: "block-a",
        backlinkRootId: "doc-a",
        isFolded: true,
        foldedItemIds: ["item-1", "item-2"],
        expandHeadingMore: true,
      }),
      markBacklinkDocumentFoldState: (map, key, value) => map.set(key, value),
    },
  );

  assert.equal(backlinkDocumentFoldMap.get("doc-a"), true);
  assert.deepEqual(
    Array.from(backlinkProtyleItemFoldMap.get("block-a").values()),
    ["item-1", "item-2"],
  );
  assert.equal(backlinkProtyleHeadingExpandMap.get("block-a"), true);
});

test("batchRenderBacklinkDocumentGroups renders empty content hint when there are no groups", () => {
  const appended = [];

  const groups = batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [],
    backlinkDataArray: [],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: {
      append(node) {
        appended.push(node);
      },
    },
    deps: {
      groupBacklinksByDocument: () => [],
      isArrayEmpty,
      emptyContentText: "empty",
      documentRef: {
        createElement(tag) {
          return { tag, style: {}, innerText: "" };
        },
      },
      createDocumentListItemElement: () => null,
      renderDocumentGroup: () => {},
    },
  });

  assert.deepEqual(groups, []);
  assert.equal(appended[0].tag, "p");
  assert.equal(appended[0].innerText, "empty");
});

test("renderBacklinkDocumentGroup preserves folded items and heading expansion across rerenders", () => {
  const backlinkDocumentFoldMap = new Map();
  const backlinkProtyleItemFoldMap = new Map();
  const backlinkProtyleHeadingExpandMap = new Map();
  const removedEditors = [];
  const addedEditors = [];
  const applySnapshots = [];
  const existingEditor = {
    id: "editor-old",
    destroyCalled: false,
    destroy() {
      this.destroyCalled = true;
    },
  };
  const backlinkDocumentEditorMap = new Map([["doc-a", existingEditor]]);

  const editor = renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-a",
      activeBacklink: {
        backlinkBlock: {
          id: "block-a",
          box: "box-a",
        },
      },
    },
    documentLiElement: {},
    editorElement: { innerHTML: "stale" },
    backlinkDocumentEditorMap,
    backlinkDocumentViewState: {},
    deps: {
      updateBacklinkDocumentLiNavigation: () => {},
      syncBacklinkDocumentProtyleState: (targetEditor) =>
        syncBacklinkDocumentProtyleState(targetEditor, {
          backlinkDocumentFoldMap,
          backlinkProtyleItemFoldMap,
          backlinkProtyleHeadingExpandMap,
          captureBacklinkProtyleState: () => ({
            backlinkBlockId: "block-a",
            backlinkRootId: "doc-a",
            isFolded: true,
            foldedItemIds: ["item-1", "item-2"],
            expandHeadingMore: true,
          }),
          markBacklinkDocumentFoldState: (map, key, value) => map.set(key, value),
        }),
      removeEditor: (targetEditor) => removedEditors.push(targetEditor.id),
      ProtyleCtor: class FakeProtyle {
        constructor(_app, _editorElement, _options) {
          this.protyle = {};
        }
      },
      app: {},
      buildBacklinkDocumentRenderOptions: () => ({}),
      getBacklinkDocumentRenderState: () => ({
        showFullDocument: false,
        contextVisibilityLevel: "nearby",
      }),
      applyCreatedBacklinkProtyleState: ({ backlinkData, protyle }) => {
        applySnapshots.push({
          backlinkId: backlinkData.backlinkBlock.id,
          foldIds: Array.from(backlinkProtyleItemFoldMap.get("block-a") || []),
          headingExpanded: backlinkProtyleHeadingExpandMap.get("block-a"),
          documentFolded: backlinkDocumentFoldMap.get("doc-a"),
          protyle,
        });
      },
      addEditor: (targetEditor, documentId) => {
        addedEditors.push(targetEditor);
        // 镜像生产接线：editorRegistry.addEditor 同时登记数组与文档维度 Map
        backlinkDocumentEditorMap.set(documentId, targetEditor);
      },
    },
  });

  assert.equal(existingEditor.destroyCalled, true);
  assert.deepEqual(removedEditors, ["editor-old"]);
  assert.equal(backlinkDocumentFoldMap.get("doc-a"), true);
  assert.deepEqual(Array.from(backlinkProtyleItemFoldMap.get("block-a").values()), [
    "item-1",
    "item-2",
  ]);
  assert.equal(backlinkProtyleHeadingExpandMap.get("block-a"), true);
  assert.deepEqual(applySnapshots.map((item) => ({
    backlinkId: item.backlinkId,
    foldIds: item.foldIds,
    headingExpanded: item.headingExpanded,
    documentFolded: item.documentFolded,
  })), [
    {
      backlinkId: "block-a",
      foldIds: ["item-1", "item-2"],
      headingExpanded: true,
      documentFolded: true,
    },
  ]);
  assert.equal(backlinkDocumentEditorMap.get("doc-a"), editor);
  assert.deepEqual(addedEditors, [editor]);
});

test("renderBacklinkDocumentGroup skips previous preview state capture when the rerender explicitly requests a clean context reset", () => {
  const backlinkDocumentFoldMap = new Map();
  const backlinkProtyleItemFoldMap = new Map();
  const backlinkProtyleHeadingExpandMap = new Map();
  const removedEditors = [];
  const addedEditors = [];
  const existingEditor = {
    id: "editor-old",
    destroyCalled: false,
    destroy() {
      this.destroyCalled = true;
    },
  };
  const backlinkDocumentEditorMap = new Map([["doc-a", existingEditor]]);
  const backlinkDocumentViewState = {};
  let syncCallCount = 0;
  let applySnapshot = null;

  renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-a",
      activeBacklink: {
        backlinkBlock: {
          id: "block-a",
          box: "box-a",
        },
      },
    },
    documentLiElement: {},
    editorElement: { innerHTML: "stale" },
    backlinkDocumentEditorMap,
    backlinkDocumentViewState,
    skipPreviousPreviewStateCapture: true,
    deps: {
      updateBacklinkDocumentLiNavigation: () => {},
      syncBacklinkDocumentProtyleState: () => {
        syncCallCount += 1;
        backlinkProtyleItemFoldMap.set("block-a", new Set(["item-1"]));
        backlinkProtyleHeadingExpandMap.set("block-a", true);
        backlinkDocumentFoldMap.set("doc-a", true);
      },
      removeEditor: (targetEditor) => removedEditors.push(targetEditor.id),
      ProtyleCtor: class FakeProtyle {
        constructor() {
          this.protyle = {};
        }
      },
      app: {},
      buildBacklinkDocumentRenderOptions: () => ({}),
      getBacklinkDocumentRenderState: () => ({
        showFullDocument: false,
        contextVisibilityLevel: "nearby",
      }),
      applyCreatedBacklinkProtyleState: ({ backlinkData, protyle }) => {
        applySnapshot = {
          backlinkId: backlinkData.backlinkBlock.id,
          foldIds: Array.from(backlinkProtyleItemFoldMap.get("block-a") || []),
          headingExpanded: backlinkProtyleHeadingExpandMap.get("block-a"),
          documentFolded: backlinkDocumentFoldMap.get("doc-a"),
          protyle,
        };
      },
      addEditor: (targetEditor) => addedEditors.push(targetEditor),
    },
  });

  assert.equal(syncCallCount, 0);
  assert.equal(existingEditor.destroyCalled, true);
  assert.deepEqual(removedEditors, ["editor-old"]);
  assert.deepEqual(applySnapshot && {
    backlinkId: applySnapshot.backlinkId,
    foldIds: applySnapshot.foldIds,
    headingExpanded: applySnapshot.headingExpanded,
    documentFolded: applySnapshot.documentFolded,
  }, {
    backlinkId: "block-a",
    foldIds: [],
    headingExpanded: undefined,
    documentFolded: undefined,
  });
  assert.equal(addedEditors.length, 1);
});

test("renderBacklinkDocumentGroup captures previous preview state by default", () => {
  const removedEditors = [];
  const syncCallTargets = [];
  const existingEditor = {
    id: "editor-old",
    destroy() {},
  };
  const backlinkDocumentEditorMap = new Map([["doc-a", existingEditor]]);

  renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-a",
      activeBacklink: {
        backlinkBlock: {
          id: "block-a",
          box: "box-a",
        },
      },
    },
    documentLiElement: {},
    editorElement: { innerHTML: "stale" },
    backlinkDocumentEditorMap,
    backlinkDocumentViewState: {},
    deps: {
      updateBacklinkDocumentLiNavigation: () => {},
      syncBacklinkDocumentProtyleState: (editor) => {
        syncCallTargets.push(editor.id);
      },
      removeEditor: (targetEditor) => removedEditors.push(targetEditor.id),
      ProtyleCtor: class FakeProtyle {
        constructor() {
          this.protyle = {};
        }
      },
      app: {},
      buildBacklinkDocumentRenderOptions: () => ({}),
      getBacklinkDocumentRenderState: () => ({
        showFullDocument: false,
        contextVisibilityLevel: "nearby",
      }),
      applyCreatedBacklinkProtyleState: () => {},
      addEditor: () => {},
    },
  });

  assert.deepEqual(syncCallTargets, ["editor-old"]);
});

test("applyCreatedBacklinkProtyleState expands full document mode and skips item hiding", () => {
  const calls = [];
  const protyleContentElement = {
    addEventListener(type) {
      calls.push(type);
    },
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: protyleContentElement,
      },
    },
    showFullDocument: true,
    deps: makeApplyCreatedProtyleDeps(calls, {
      defaultExpandedListItemLevel: 2,
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-document",
    "expand-all-items",
    "expand-heading",
    "highlight",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState keeps the document collapsed in full mode when fold state is preserved", () => {
  const calls = [];
  const backlinkDocumentViewState = {
    documentFoldMap: new Map([["doc-a", true]]),
    documentVisibilityLevelMap: new Map([["doc-a", "full"]]),
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    showFullDocument: true,
    deps: makeApplyCreatedProtyleDeps(calls, {
      getBacklinkDocumentRenderState: () => ({
        isFolded: true,
        contextVisibilityLevel: "full",
        showFullDocument: true,
      }),
      backlinkDocumentViewState,
      defaultExpandedListItemLevel: 2,
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "collapse-document",
    "expand-all-items",
    "expand-heading",
    "highlight",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState expands one more local layer in nearby mode", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState fully expands the local preview in extended mode", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "extended",
    deps: makeApplyCreatedProtyleDeps(calls),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-all-items",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState folds planner-collapsed list items before hiding the source window", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        core: {
          contextPlan: {
            bodyRange: {
              startBlockId: "item-a",
              endBlockId: "block-child",
              windowBlockIds: ["item-a", "block-a", "list-child", "item-child", "block-child"],
            },
            orderedVisibleBlockIds: ["item-a", "block-a"],
            collapsedBlockIds: ["list-child", "item-child", "block-child"],
          },
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "core",
    deps: makeApplyCreatedProtyleDeps(calls, {
      foldListItemNodeByIdSet: (_element, idSet) =>
        calls.push(`fold-by-id-set:${Array.from(idSet).join(",")}`),
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "fold-by-id-set:list-child,item-child,block-child",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState still applies nearby depth expansion when planner collapsed ids contain no foldable list items", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        nearby: {
          anchorBlockId: "item-parent",
          focusBlockId: "block-a",
          contextPlan: {
            bodyRange: {
              startBlockId: "item-parent",
              endBlockId: "block-next",
              windowBlockIds: [
                "item-parent",
                "block-parent",
                "list-parent",
                "item-prev",
                "block-prev",
                "item-a",
                "block-a",
                "item-next",
                "block-next",
              ],
            },
            orderedVisibleBlockIds: [
              "item-parent",
              "block-parent",
              "item-prev",
              "block-prev",
              "item-a",
              "block-a",
              "item-next",
              "block-next",
            ],
            collapsedBlockIds: ["list-parent"],
          },
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls, {
      foldListItemNodeByIdSet: (_element, idSet) => {
        calls.push(`fold-by-id-set:${Array.from(idSet).join(",")}`);
        return false;
      },
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "fold-by-id-set:list-parent",
    "expand-by-depth:2",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState skips source window hiding when preview dom has no original backlink block id", () => {
  const calls = [];
  const protyleContentElement = {
    querySelector(selector) {
      if (selector === "[data-node-id='block-a']") {
        return null;
      }
      return null;
    },
    addEventListener(type) {
      calls.push(type);
    },
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: protyleContentElement,
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "highlight",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState still applies nearby source window hiding when the folded list item anchor exists but the inner backlink block is not rendered yet", () => {
  const calls = [];
  const protyleContentElement = {
    querySelector(selector) {
      if (selector === "[data-node-id='block-a']") {
        return null;
      }
      if (selector === "[data-node-id='item-a']") {
        return {};
      }
      return null;
    },
    addEventListener(type) {
      calls.push(type);
    },
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        nearby: {
          anchorBlockId: "item-a",
          focusBlockId: "block-a",
          windowBlockIds: ["item-prev", "item-a", "block-a", "item-next"],
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: protyleContentElement,
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState applies source window hiding when only contextPlan bodyRange is available", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        nearby: {
          focusBlockId: "block-a",
          anchorBlockId: "block-a",
          contextPlan: {
            bodyRange: {
              startBlockId: "block-a",
              endBlockId: "block-b",
              windowBlockIds: ["block-a", "block-b"],
            },
          },
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls, {
      defaultExpandedListItemLevel: 0,
      expandListItemNodeByDepth: () => calls.push("expand-by-depth"),
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState still applies source window hiding when only contextPlan identity and bodyRange are available", () => {
  const calls = [];
  const protyleContentElement = {
    querySelector(selector) {
      if (selector === "[data-node-id='block-a']") {
        return null;
      }
      if (selector === "[data-node-id='item-a']") {
        return {};
      }
      return null;
    },
    addEventListener(type) {
      calls.push(type);
    },
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        nearby: {
          contextPlan: {
            identity: {
              anchorBlockId: "item-a",
              focusBlockId: "block-a",
            },
            bodyRange: {
              startBlockId: "item-prev",
              endBlockId: "item-next",
              windowBlockIds: ["item-prev", "item-a", "block-a", "item-next"],
            },
          },
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: protyleContentElement,
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState retries source window hiding after the original backlink block appears", () => {
  const calls = [];
  let backlinkBlockVisible = false;
  const protyleContentElement = {
    querySelector(selector) {
      if (selector === "[data-node-id='block-a']") {
        return backlinkBlockVisible ? {} : null;
      }
      return null;
    },
    addEventListener(type) {
      calls.push(type);
    },
  };

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: protyleContentElement,
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls, {
      delayedTwiceRefresh: (callback) => {
        backlinkBlockVisible = true;
        callback();
      },
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("applyCreatedBacklinkProtyleState skips related list filtering for nearby list item source windows", () => {
  const calls = [];

  applyCreatedBacklinkProtyleState({
    backlinkData: {
      backlinkBlock: {
        id: "block-a",
        root_id: "doc-a",
      },
      sourceWindows: {
        nearby: {
          anchorBlockId: "item-a",
          focusBlockId: "block-a",
        },
      },
    },
    documentLiElement: { id: "li-a" },
    protyle: {
      protyle: {
        contentElement: {
          querySelector(selector) {
            return selector === "[data-node-id='block-a']" ? {} : null;
          },
          addEventListener(type) {
            calls.push(type);
          },
        },
      },
    },
    contextVisibilityLevel: "nearby",
    deps: makeApplyCreatedProtyleDeps(calls, {
      queryParams: { backlinkKeywordStr: "", includeRelatedDefBlockIds: new Set(["def-a"]) },
    }),
  });

  assert.deepEqual(calls, [
    "emit",
    "expand-by-depth:2",
    "expand-heading",
    "hide-window",
    "highlight",
    "hide-window",
    "highlight",
    "touchend",
  ]);
});

test("batchRenderBacklinkDocumentGroups skips rendering Protyle for folded documents", () => {
  const renderedGroups = [];
  const backlinkDocumentFoldMap = new Map([["doc-folded", true]]);
  const appendedNodes = [];

  function makeMockElement(tag) {
    const classSet = new Set();
    const attrs = new Map();
    const children = [];
    return {
      tag,
      classList: {
        add(...cls) {
          cls.forEach((c) => classSet.add(c));
        },
        remove(...cls) {
          cls.forEach((c) => classSet.delete(c));
        },
        contains(c) {
          return classSet.has(c);
        },
      },
      setAttribute(k, v) {
        attrs.set(k, v);
      },
      getAttribute(k) {
        return attrs.get(k);
      },
      append(child) {
        children.push(child);
      },
      querySelector() {
        return null;
      },
      style: {},
    };
  }

  batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [{ id: "doc-folded" }, { id: "doc-expanded" }],
    backlinkDataArray: [
      { backlinkBlock: { id: "b-1", root_id: "doc-folded" } },
      { backlinkBlock: { id: "b-2", root_id: "doc-expanded" } },
    ],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: {
      append(node) {
        appendedNodes.push(node);
      },
      closest() {
        return null;
      },
    },
    deps: {
      groupBacklinksByDocument: () => [
        { documentId: "doc-folded", activeBacklink: { backlinkBlock: { id: "b-1" } } },
        { documentId: "doc-expanded", activeBacklink: { backlinkBlock: { id: "b-2" } } },
      ],
      isArrayEmpty: (arr) => !arr || arr.length === 0,
      emptyContentText: "empty",
      documentRef: {
        createElement(tag) {
          return makeMockElement(tag);
        },
      },
      createDocumentListItemElement: () => makeMockElement("div"),
      renderDocumentGroup: (group) => {
        renderedGroups.push(group.documentId);
      },
      backlinkDocumentFoldMap,
      IntersectionObserverCtor: null,
    },
  });

  // 折叠的 doc-folded 不渲染 Protyle，展开的 doc-expanded 正常渲染
  assert.deepEqual(renderedGroups, ["doc-expanded"]);
  assert.equal(appendedNodes.length, 2);
});

test("batchRenderBacklinkDocumentGroups defers Protyle mounting until cards intersect viewport", () => {
  const renderedGroups = [];
  const observedTargets = [];
  const unobservedTargets = [];
  let triggerIntersect = null;

  class MockIntersectionObserver {
    constructor(callback) {
      triggerIntersect = callback;
    }
    observe(target) {
      observedTargets.push(target);
    }
    unobserve(target) {
      unobservedTargets.push(target);
    }
    disconnect() {}
  }

  function makeMockElement(tag) {
    const classSet = new Set();
    const attrs = new Map();
    const children = [];
    return {
      tag,
      classList: {
        add(...cls) {
          cls.forEach((c) => classSet.add(c));
        },
        remove(...cls) {
          cls.forEach((c) => classSet.delete(c));
        },
        contains(c) {
          return classSet.has(c);
        },
      },
      setAttribute(k, v) {
        attrs.set(k, v);
      },
      getAttribute(k) {
        return attrs.get(k);
      },
      append(child) {
        children.push(child);
      },
      querySelector() {
        return null;
      },
      style: {},
    };
  }

  batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [{ id: "doc-1" }, { id: "doc-2" }],
    backlinkDataArray: [
      { backlinkBlock: { id: "b-1", root_id: "doc-1" } },
      { backlinkBlock: { id: "b-2", root_id: "doc-2" } },
    ],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: {
      append() {},
      closest() {
        return null;
      },
    },
    deps: {
      groupBacklinksByDocument: () => [
        { documentId: "doc-1", activeBacklink: { backlinkBlock: { id: "b-1" } } },
        { documentId: "doc-2", activeBacklink: { backlinkBlock: { id: "b-2" } } },
      ],
      isArrayEmpty: (arr) => !arr || arr.length === 0,
      emptyContentText: "empty",
      documentRef: {
        createElement(tag) {
          return makeMockElement(tag);
        },
      },
      createDocumentListItemElement: () => makeMockElement("div"),
      renderDocumentGroup: (group) => {
        renderedGroups.push(group.documentId);
      },
      backlinkDocumentFoldMap: new Map(),
      IntersectionObserverCtor: MockIntersectionObserver,
    },
  });

  // 观察器已挂上，但尚未进入视口，不应立即渲染
  assert.equal(observedTargets.length, 2);
  assert.deepEqual(renderedGroups, []);

  // 模拟只有 doc-1 进入可视区域
  triggerIntersect([{ target: observedTargets[0], isIntersecting: true }]);
  assert.deepEqual(renderedGroups, ["doc-1"]);
  assert.equal(unobservedTargets.length, 1);
  assert.equal(unobservedTargets[0], observedTargets[0]);

  // 清理观察器
  clearBacklinkCardObserver();
});

test("safeDestroyProtyle destroys protyle.ws before calling editor.destroy", () => {
  const callSequence = [];
  const mockEditor = {
    protyle: {
      ws: {
        destroy() {
          callSequence.push("ws.destroy");
        },
      },
    },
    destroy() {
      callSequence.push("editor.destroy");
    },
  };

  safeDestroyProtyle(mockEditor);

  assert.deepEqual(callSequence, ["ws.destroy", "editor.destroy"]);
});

test("safeDestroyProtyle handles missing ws or thrown errors gracefully", () => {
  let editorDestroyCalled = false;
  const mockEditorWithoutWs = {
    destroy() {
      editorDestroyCalled = true;
    },
  };

  safeDestroyProtyle(mockEditorWithoutWs);
  assert.equal(editorDestroyCalled, true);

  // 防御性：空输入不崩溃
  assert.doesNotThrow(() => safeDestroyProtyle(null));
  assert.doesNotThrow(() => safeDestroyProtyle({}));

  // 防御性：ws.destroy 报错不影响 editor.destroy
  let destroyedAfterError = false;
  const buggyWsEditor = {
    protyle: {
      ws: {
        destroy() {
          throw new Error("ws failure");
        },
      },
    },
    destroy() {
      destroyedAfterError = true;
    },
  };
  safeDestroyProtyle(buggyWsEditor);
  assert.equal(destroyedAfterError, true);
});

test("safeDestroyProtyle gracefully defers closing raw WebSocket in CONNECTING state", () => {
  let closeImmediateCalled = false;
  let closeOnOpenCalled = false;
  const mockRawWs = {
    readyState: 0, // CONNECTING
    onerror: () => {},
    onmessage: () => {},
    onclose: () => {},
    onopen: null,
    close() {
      closeImmediateCalled = true;
    },
  };

  const wsModel = {
    ws: mockRawWs,
    destroy() {
      // 若 ws 字段存在则通常直接调用 this.ws.close()
      if (this.ws) {
        this.ws.close();
      }
    },
  };

  let editorDestroyCalled = false;
  const mockEditor = {
    protyle: {
      ws: wsModel,
    },
    destroy() {
      editorDestroyCalled = true;
    },
  };

  safeDestroyProtyle(mockEditor);

  // 底层 ws 引用被安全解绑，立即 close 未被调用
  assert.equal(closeImmediateCalled, false);
  assert.equal(wsModel.ws, null);
  assert.equal(editorDestroyCalled, true);
  assert.equal(mockRawWs.onerror, null);
  assert.equal(mockRawWs.onmessage, null);
  assert.equal(mockRawWs.onclose, null);

  // 验证 onopen 回调被注入，连接建立后可完成安全关闭
  assert.equal(typeof mockRawWs.onopen, "function");
  mockRawWs.close = () => {
    closeOnOpenCalled = true;
  };
  mockRawWs.onopen();
  assert.equal(closeOnOpenCalled, true);
});

test("renderBacklinkDocumentGroup skips Protyle construction and returns null when document is folded", () => {
  let navUpdated = false;
  let protyleCreated = false;
  let oldEditorDestroyed = false;

  const existingEditor = {
    destroy() {
      oldEditorDestroyed = true;
    },
  };

  const documentLiElement = {
    classList: {
      contains(cls) {
        return cls === "backlink-hide";
      },
    },
  };
  const editorElement = { innerHTML: "dirty content" };

  const result = renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-folded",
      activeBacklink: {
        backlinkBlock: { id: "block-1", box: "box-1" },
      },
    },
    documentLiElement,
    editorElement,
    backlinkDocumentEditorMap: new Map([["doc-folded", existingEditor]]),
    backlinkDocumentViewState: {},
    deps: {
      updateBacklinkDocumentLiNavigation: () => {
        navUpdated = true;
      },
      syncBacklinkDocumentProtyleState: () => {},
      removeEditor: () => {},
      getBacklinkDocumentRenderState: () => ({ isFolded: true }),
      ProtyleCtor: class FakeProtyle {
        constructor() {
          protyleCreated = true;
        }
      },
      app: {},
      buildBacklinkDocumentRenderOptions: () => ({}),
      applyCreatedBacklinkProtyleState: () => {},
      addEditor: () => {},
    },
  });

  assert.equal(result, null);
  assert.equal(navUpdated, true);
  assert.equal(oldEditorDestroyed, true);
  assert.equal(protyleCreated, false);
  assert.equal(editorElement.innerHTML, "");
});

test("isElementInViewport evaluates boundaries correctly", () => {
  // 无 getBoundingClientRect 时默认安全通过
  assert.equal(isElementInViewport(null), true);
  assert.equal(isElementInViewport({}), true);

  // 隐藏元素（宽高为0）不可见
  const zeroSizeEl = {
    getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, bottom: 0 }),
  };
  assert.equal(isElementInViewport(zeroSizeEl), false);

  // 视口内元素
  const inViewEl = {
    getBoundingClientRect: () => ({ width: 200, height: 100, top: 50, bottom: 150 }),
  };
  assert.equal(isElementInViewport(inViewEl), true);

  // 距离视口远处的元素（超出 buffer）
  const farBelowEl = {
    getBoundingClientRect: () => ({ width: 200, height: 100, top: 3000, bottom: 3100 }),
  };
  assert.equal(isElementInViewport(farBelowEl), false);
});

test("findScrollContainer finds known scroll containers or returns null", () => {
  assert.equal(findScrollContainer(null), null);
  assert.equal(findScrollContainer({}), null);

  const mockBottomEl = {
    closest(selector) {
      if (selector.includes(".backlink-panel-document-bottom__area")) {
        return { id: "bottom-container" };
      }
      return null;
    },
  };
  assert.deepEqual(findScrollContainer(mockBottomEl), { id: "bottom-container" });
});

test("renderBacklinkDocumentGroup preserves editor minHeight during rerender to prevent layout collapse", () => {
  const stylesApplied = [];
  const editorElement = {
    offsetHeight: 320,
    style: {
      minHeight: "",
      set minHeight(val) {
        stylesApplied.push(val);
        this._minHeight = val;
      },
      get minHeight() {
        return this._minHeight;
      },
    },
    innerHTML: "old",
  };

  const addedEditors = [];
  const renderBacklinkGroupResult = renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-height",
      activeBacklink: {
        backlinkBlock: { id: "block-h", box: "box-h" },
      },
    },
    documentLiElement: {},
    editorElement,
    backlinkDocumentEditorMap: new Map(),
    backlinkDocumentViewState: {},
    deps: {
      updateBacklinkDocumentLiNavigation: () => {},
      syncBacklinkDocumentProtyleState: () => {},
      removeEditor: () => {},
      getBacklinkDocumentRenderState: () => ({ isFolded: false, showFullDocument: true }),
      ProtyleCtor: class FakeProtyle {
        constructor() {
          this.protyle = {};
        }
      },
      app: {},
      buildBacklinkDocumentRenderOptions: () => ({}),
      applyCreatedBacklinkProtyleState: () => {},
      addEditor: (editor, docId) => {
        addedEditors.push(docId);
      },
    },
  });

  assert.notEqual(renderBacklinkGroupResult, null);
  assert.deepEqual(addedEditors, ["doc-height"]);
  // 在重渲染时设置了高度占位，渲染完成后恢复为 auto
  assert.deepEqual(stylesApplied, ["320px", "auto"]);
});

test("renderBacklinkDocumentGroup constructs Protyle without { websocket: false } and wires after callback", () => {
  const ctorCalls = [];
  let filterAppliedCount = 0;
  let highlightAppliedCount = 0;
  let capturedOptions = null;

  const editor = renderBacklinkDocumentGroup({
    documentGroup: {
      documentId: "doc-live",
      activeBacklink: {
        backlinkBlock: { id: "block-live", root_id: "doc-live", box: "box-1" },
        sourceWindows: {
          core: {
            rootId: "doc-live",
            anchorBlockId: "block-live",
            focusBlockId: "block-live",
            windowBlockIds: ["block-live"],
          },
        },
      },
    },
    documentLiElement: {},
    editorElement: { innerHTML: "" },
    backlinkDocumentEditorMap: new Map(),
    backlinkDocumentViewState: {},
    deps: {
      updateBacklinkDocumentLiNavigation: () => {},
      syncBacklinkDocumentProtyleState: () => {},
      removeEditor: () => {},
      getBacklinkDocumentRenderState: () => ({ isFolded: false, showFullDocument: false, contextVisibilityLevel: "core" }),
      ProtyleCtor: class FakeProtyle {
        constructor(...args) {
          ctorCalls.push(args);
          capturedOptions = args[2];
          this.protyle = {
            contentElement: {
              isConnected: true,
              querySelector: () => ({}),
              addEventListener: () => {},
            },
          };
        }
      },
      app: { id: "app" },
      buildBacklinkDocumentRenderOptions: () => ({
        blockId: "block-live",
        render: { scroll: false },
      }),
      applyCreatedBacklinkProtyleState: ({ protyle }) => {
        applyCreatedBacklinkProtyleState({
          backlinkData: {
            backlinkBlock: { id: "block-live", root_id: "doc-live" },
            sourceWindows: {
              core: {
                rootId: "doc-live",
                anchorBlockId: "block-live",
                focusBlockId: "block-live",
                windowBlockIds: ["block-live"],
              },
            },
          },
          documentLiElement: {},
          protyle,
          contextVisibilityLevel: "core",
          showFullDocument: false,
          deps: makeApplyCreatedProtyleDeps([], {
            hideBlocksOutsideBacklinkSourceWindow: () => {
              filterAppliedCount += 1;
            },
            highlightElementTextByCss: () => {
              highlightAppliedCount += 1;
            },
            delayedTwiceRefresh: () => {},
          }),
        });
      },
      addEditor: () => {},
    },
  });

  // 必须使用 3 参数构造，严禁传入 { websocket: false } 导致 Protyle 跳过 getDoc 与 removeLoading 而永久转圈
  assert.equal(ctorCalls.length, 1);
  assert.equal(ctorCalls[0].length, 3);
  assert.equal(typeof capturedOptions.after, "function");

  // 模拟思源 getDoc -> onGet -> removeLoading 完成后触发 after 钩子
  capturedOptions.after(editor);
  assert.equal(filterAppliedCount, 2);
  assert.equal(highlightAppliedCount, 2);
});

test("findScrollContainer prefers .backlinkList over overflow-visible .sy__backlink in Dock mode", () => {
  const originalGetComputedStyle = globalThis.getComputedStyle;
  try {
    const syBacklinkEl = { id: "sy-backlink" };
    const backlinkListEl = { id: "backlink-list" };
    globalThis.getComputedStyle = (el) => {
      if (el === syBacklinkEl) {
        return { overflowY: "visible" };
      }
      if (el === backlinkListEl) {
        return { overflowY: "auto" };
      }
      return { overflowY: "visible" };
    };

    const targetEl = {
      closest(selector) {
        if (selector.includes(".backlinkList")) {
          return backlinkListEl;
        }
        if (selector.includes(".sy__backlink")) {
          return syBacklinkEl;
        }
        return null;
      },
    };

    assert.equal(findScrollContainer(targetEl), backlinkListEl);
  } finally {
    globalThis.getComputedStyle = originalGetComputedStyle;
  }
});

test("batchRenderBacklinkDocumentGroups sets IntersectionObserver root to real scroll container (.backlinkList)", () => {
  const observerConfigs = [];
  const backlinkListEl = { id: "backlink-list" };

  class MockIntersectionObserver {
    constructor(_cb, options) {
      observerConfigs.push(options);
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [{ id: "doc-1", content: "Doc 1" }],
    backlinkDataArray: [{ backlinkBlock: { id: "b-1", root_id: "doc-1" } }],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: {
      closest(selector) {
        return selector.includes(".backlinkList") ? backlinkListEl : null;
      },
      append() {},
    },
    deps: {
      groupBacklinksByDocument: () => [
        { documentId: "doc-1", backlinks: [{ backlinkBlock: { id: "b-1", root_id: "doc-1" } }] },
      ],
      isArrayEmpty,
      documentRef: {
        createElement: () => ({ classList: { add() {} }, style: {}, setAttribute() {}, append() {} }),
      },
      createDocumentListItemElement: () => ({ classList: { add() {} } }),
      renderDocumentGroup: () => {},
      IntersectionObserverCtor: MockIntersectionObserver,
    },
  });

  clearBacklinkCardObserver();
  assert.equal(observerConfigs.length, 1);
  assert.equal(observerConfigs[0].root, backlinkListEl);
});

test("clearBacklinkCardObserver isolates observer cleanup by hostElement", () => {
  const disconnectedHosts = [];

  function makeMockObserver(hostName) {
    return class {
      observe() {}
      unobserve() {}
      disconnect() {
        disconnectedHosts.push(hostName);
      }
    };
  }

  const hostA = { name: "hostA", closest: () => null, append() {} };
  const hostB = { name: "hostB", closest: () => null, append() {} };

  const makeDeps = (hostName) => ({
    groupBacklinksByDocument: () => [
      { documentId: "doc-1", backlinks: [{ backlinkBlock: { id: "b-1", root_id: "doc-1" } }] },
    ],
    isArrayEmpty,
    documentRef: {
      createElement: () => ({ classList: { add() {} }, style: {}, setAttribute() {}, append() {} }),
    },
    createDocumentListItemElement: () => ({ classList: { add() {} } }),
    renderDocumentGroup: () => {},
    IntersectionObserverCtor: makeMockObserver(hostName),
  });

  batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [{ id: "doc-1", content: "Doc 1" }],
    backlinkDataArray: [{ backlinkBlock: { id: "b-1", root_id: "doc-1" } }],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: hostA,
    deps: makeDeps("hostA"),
  });
  batchRenderBacklinkDocumentGroups({
    backlinkDocumentArray: [{ id: "doc-1", content: "Doc 1" }],
    backlinkDataArray: [{ backlinkBlock: { id: "b-1", root_id: "doc-1" } }],
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkULElement: hostB,
    deps: makeDeps("hostB"),
  });

  clearBacklinkCardObserver(hostA);
  assert.deepEqual(disconnectedHosts, ["hostA"]);

  clearBacklinkCardObserver(hostB);
  assert.deepEqual(disconnectedHosts, ["hostA", "hostB"]);
});
