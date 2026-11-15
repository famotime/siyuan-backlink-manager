import test from "node:test";
import assert from "node:assert/strict";

import { createBacklinkPanelBulkActions } from "../src/components/panel/backlink-panel-controller-bulk.js";

test("setAllBacklinkDocumentContextVisibilityLevel updates all current documents without changing fold state", () => {
  const state = {
    backlinkULElement: {
      querySelectorAll() {
        return [];
      },
    },
    backlinkDocumentViewState: {
      globalContextVisibilityLevel: "core",
      documentVisibilityLevelMap: new Map(),
      documentFoldMap: new Map([["doc-a", true]]),
    },
    backlinkDocumentGroupArray: [
      { documentId: "doc-a" },
      { documentId: "doc-b" },
    ],
  };
  const refreshCalls = [];

  const bulkActions = createBacklinkPanelBulkActions({
    state,
    expandBacklinkDocument() {},
    collapseBacklinkDocument() {},
    expandAllListItemNode() {},
    collapseAllListItemNode() {},
    syHasChildListNode() {
      return false;
    },
    markBacklinkDocumentVisibilityLevel(viewState, documentId, level) {
      viewState.documentVisibilityLevelMap.set(documentId, level);
    },
    refreshBacklinkDocumentGroupById(documentId, options) {
      refreshCalls.push({ documentId, options });
    },
  });

  bulkActions.setAllBacklinkDocumentContextVisibilityLevel("extended");

  assert.equal(state.backlinkDocumentViewState.globalContextVisibilityLevel, "extended");
  assert.equal(
    state.backlinkDocumentViewState.documentVisibilityLevelMap.get("doc-a"),
    "extended",
  );
  assert.equal(
    state.backlinkDocumentViewState.documentVisibilityLevelMap.get("doc-b"),
    "extended",
  );
  assert.equal(state.backlinkDocumentViewState.documentFoldMap.get("doc-a"), true);
  assert.equal(state.backlinkDocumentViewState.documentFoldMap.has("doc-b"), false);
  assert.deepEqual(refreshCalls, [
    { documentId: "doc-a", options: { skipPreviousPreviewStateCapture: true } },
    { documentId: "doc-b", options: { skipPreviousPreviewStateCapture: true } },
  ]);
});

test("setAllBacklinkDocumentContextVisibilityLevel clears cached preview expansion state before rerendering", () => {
  const state = {
    backlinkULElement: {
      querySelectorAll() {
        return [];
      },
    },
    backlinkDocumentViewState: {
      globalContextVisibilityLevel: "full",
      documentVisibilityLevelMap: new Map(),
      documentFoldMap: new Map(),
    },
    backlinkProtyleItemFoldMap: new Map([
      ["block-a", new Set(["item-a"])],
      ["block-b", new Set(["item-b"])],
    ]),
    backlinkProtyleHeadingExpandMap: new Map([
      ["block-a", true],
      ["block-b", true],
    ]),
    backlinkDocumentGroupArray: [
      {
        documentId: "doc-a",
        activeBacklink: {
          backlinkBlock: {
            id: "block-a",
          },
        },
      },
      {
        documentId: "doc-b",
        activeBacklink: {
          backlinkBlock: {
            id: "block-b",
          },
        },
      },
    ],
  };

  const bulkActions = createBacklinkPanelBulkActions({
    state,
    expandBacklinkDocument() {},
    collapseBacklinkDocument() {},
    expandAllListItemNode() {},
    collapseAllListItemNode() {},
    syHasChildListNode() {
      return false;
    },
    markBacklinkDocumentVisibilityLevel(viewState, documentId, level) {
      viewState.documentVisibilityLevelMap.set(documentId, level);
    },
    refreshBacklinkDocumentGroupById() {},
  });

  bulkActions.setAllBacklinkDocumentContextVisibilityLevel("nearby");

  assert.equal(state.backlinkProtyleItemFoldMap.has("block-a"), false);
  assert.equal(state.backlinkProtyleItemFoldMap.has("block-b"), false);
  assert.equal(state.backlinkProtyleHeadingExpandMap.has("block-a"), false);
  assert.equal(state.backlinkProtyleHeadingExpandMap.has("block-b"), false);
});

test("setAllBacklinkDocumentContextVisibilityLevel skips rerender when all documents are already at the target level", () => {
  const refreshCalls = [];
  const state = {
    backlinkDocumentViewState: {
      globalContextVisibilityLevel: "extended",
      documentVisibilityLevelMap: new Map([
        ["doc-a", "extended"],
        ["doc-b", "extended"],
      ]),
      documentFoldMap: new Map(),
    },
    backlinkDocumentGroupArray: [
      { documentId: "doc-a" },
      { documentId: "doc-b" },
    ],
  };

  const bulkActions = createBacklinkPanelBulkActions({
    state,
    expandBacklinkDocument() {},
    collapseBacklinkDocument() {},
    expandAllListItemNode() {},
    collapseAllListItemNode() {},
    syHasChildListNode() {
      return false;
    },
    markBacklinkDocumentVisibilityLevel() {},
    refreshBacklinkDocumentGroupById(documentId) {
      refreshCalls.push(documentId);
    },
  });

  bulkActions.setAllBacklinkDocumentContextVisibilityLevel("extended");

  assert.equal(refreshCalls.length, 0);
});
