import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBacklinkDocumentListItemHtml,
  createBacklinkDocumentListItemElement,
  updateBacklinkDocumentLiNavigation,
} from "../src/components/panel/backlink-document-row.js";

test("buildBacklinkDocumentListItemHtml renders document title with full name tooltip and progress text", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: "Document A",
    docAriaText: "A".repeat(120),
    progressText: "2/3",
    breadcrumbItems: [
      { id: "doc-a", label: "Document A", clickable: false },
      { id: "heading-1", label: "二、Skills", clickable: true },
      { id: "heading-2", label: "1. Skills 是什么？", clickable: true },
    ],
    contextControlState: {
      contextVisibilityLevel: "core",
      levelLabel: "核心",
      nextActionText: "下一步：近邻",
      visibleSourceSummary: "已显示：反链块",
      budgetHint: "部分上下文已裁剪，继续展开查看更多",
      previousDisabled: true,
      nextDisabled: false,
    },
  });

  assert.match(html, /Document A/);
  assert.match(html, /class="b3-list-item__text ariaLabel"/);
  assert.match(html, /data-position="parentE"/);
  assert.match(html, /data-tooltip-encoding="none"/);
  assert.match(html, /data-delay="200"/);
  assert.match(html, /aria-label="Document A"/);
  assert.doesNotMatch(html, /b3-list-item__text[^>]*title=/);
  assert.match(html, /2\/3/);
  assert.doesNotMatch(
    html,
    /aria-label="左键在新页签打开，右键在右侧分屏打开"/,
  );
  assert.doesNotMatch(html, /title="左键在新页签打开，右键在右侧分屏打开"/);
  assert.doesNotMatch(html, /aria-label="A{100}"/);
  assert.match(html, /backlink-document-header-row/);
  assert.match(html, /backlink-document-title-row/);
  assert.match(html, /backlink-document-nav-group/);
  assert.match(html, /backlink-context-control-row/);
  assert.match(html, /protyle-breadcrumb__bar/);
  assert.match(html, /backlink-breadcrumb-row/);
  assert.match(html, /data-node-id="heading-1"/);
  assert.match(html, /1\. Skills 是什么/);
  assert.match(html, /backlink-context-step-button/);
  assert.match(html, /backlink-context-step-button previous/);
  assert.match(html, /backlink-context-step-button next/);
  assert.match(html, /backlink-context-state-group/);
  assert.match(
    html,
    /backlink-chip backlink-chip--flat backlink-context-state active/,
  );
  assert.doesNotMatch(html, /backlink-context-next-action/);
  assert.doesNotMatch(html, /backlink-context-visible-summary/);
  assert.doesNotMatch(html, /backlink-context-source/);
  assert.doesNotMatch(html, /backlink-context-summary/);
  assert.doesNotMatch(html, /标题：/);
  assert.doesNotMatch(html, /列表：/);
  assert.match(html, /backlink-context-budget-hint/);
  assert.match(html, /部分上下文已裁剪/);
});

test("updateBacklinkDocumentLiNavigation updates progress text, aria label, breadcrumb, and disabled state", () => {
  const progressElement = { textContent: "" };
  const previousButton = { classList: { toggle: (name, state) => (previousButton[name] = state) } };
  const nextButton = { classList: { toggle: (name, state) => (nextButton[name] = state) } };
  const textElement = {
    attrs: {},
    classList: {
      items: new Set(),
      add(name) {
        this.items.add(name);
      },
      remove(name) {
        this.items.delete(name);
      },
      contains(name) {
        return this.items.has(name);
      },
    },
    textContent: "Document A",
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const breadcrumbElement = { innerHTML: "" };
  const controlRowElement = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
  };
  const previousContextButton = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const nextContextButton = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const stateGroupElement = { innerHTML: "" };
  const budgetHintElement = { textContent: "" };
  const matchHintElement = {
    attrs: {},
    style: {},
    textContent: "",
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
  };
  const documentLiElement = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    querySelector(selector) {
      if (selector === ".backlink-nav-progress") return progressElement;
      if (selector === ".previous-backlink-icon") return previousButton;
      if (selector === ".next-backlink-icon") return nextButton;
      if (selector === ".b3-list-item__text") return textElement;
      if (selector === ".backlink-context-control-row") return controlRowElement;
      if (selector === ".backlink-breadcrumb-row") return breadcrumbElement;
      if (selector === ".backlink-context-step-button.previous") return previousContextButton;
      if (selector === ".backlink-context-step-button.next") return nextContextButton;
      if (selector === ".backlink-context-state-group") return stateGroupElement;
      if (selector === ".backlink-context-budget-hint") return budgetHintElement;
      if (selector === ".backlink-context-match-hint") return matchHintElement;
      return null;
    },
  };

  updateBacklinkDocumentLiNavigation(documentLiElement, {
    documentName: "Document A",
    progressText: "1/1",
    backlinks: [{}, {}],
    activeBacklink: {
      backlinkBlock: {
        id: "block-a",
        content: "content",
      },
      blockPaths: [
        { id: "doc-a", name: "Document A", type: "d", subType: "", children: [] },
        { id: "heading-1", name: "二、Skills", type: "h", subType: "h2", children: [] },
        { id: "heading-2", name: "1. Skills 是什么？", type: "h", subType: "h2", children: [] },
      ],
    },
  }, {
    contextVisibilityLevel: "nearby",
    levelLabel: "近邻",
    nextLevelLabel: "扩展",
    nextActionText: "下一步：扩展",
    visibleSourceSummary: "已显示：父级、前相邻块",
    budgetHint: "部分上下文已裁剪，继续展开查看更多",
    previousDisabled: false,
    nextDisabled: false,
  });

  assert.equal(documentLiElement.attrs["data-backlink-block-id"], "block-a");
  assert.equal(progressElement.textContent, "1/1");
  assert.equal(textElement.attrs["aria-label"], "Document A");
  assert.equal(textElement.attrs.title, undefined);
  assert.equal(textElement.attrs["data-position"], "parentE");
  assert.equal(textElement.attrs["data-tooltip-encoding"], "none");
  assert.equal(textElement.attrs["data-delay"], "200");
  assert.equal(textElement.classList.contains("ariaLabel"), true);
  assert.match(breadcrumbElement.innerHTML, /protyle-breadcrumb__item/);
  assert.match(breadcrumbElement.innerHTML, /data-node-id="heading-1"/);
  assert.match(breadcrumbElement.innerHTML, /1\. Skills 是什么/);
  assert.doesNotMatch(breadcrumbElement.innerHTML, /Document A/);
  assert.equal(controlRowElement.attrs["data-context-level"], "近邻");
  assert.equal(
    previousContextButton.attrs["aria-label"],
    "切换到上一个上下文层级",
  );
  assert.equal(
    nextContextButton.attrs["aria-label"],
    "切换到下一个上下文层级",
  );
  assert.equal(previousContextButton.attrs.disabled, undefined);
  assert.equal(nextContextButton.attrs.disabled, undefined);
  assert.match(
    stateGroupElement.innerHTML,
    /backlink-chip backlink-chip--flat backlink-context-state active/,
  );
  assert.match(stateGroupElement.innerHTML, /近邻/);
  assert.equal(budgetHintElement.textContent, "部分上下文已裁剪，继续展开查看更多");
  assert.equal(previousButton.disabled, false);
  assert.equal(nextButton.disabled, false);
});

test("updateBacklinkDocumentLiNavigation keeps context step buttons enabled for cyclic navigation", () => {
  const previousContextButton = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const nextContextButton = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const documentLiElement = {
    setAttribute() {},
    querySelector(selector) {
      if (selector === ".backlink-context-step-button.previous") {
        return previousContextButton;
      }
      if (selector === ".backlink-context-step-button.next") {
        return nextContextButton;
      }
      return null;
    },
  };

  const documentGroup = {
    progressText: "1/1",
    backlinks: [{}],
    activeBacklink: {
      backlinkBlock: {
        id: "block-a",
        content: "content",
      },
      contextBundle: {
        matchSummaryList: [],
      },
    },
  };

  updateBacklinkDocumentLiNavigation(documentLiElement, documentGroup, {
    contextVisibilityLevel: "core",
    previousDisabled: false,
    nextDisabled: false,
  });

  assert.equal(previousContextButton.attrs.disabled, undefined);
  assert.equal(nextContextButton.attrs.disabled, undefined);

  updateBacklinkDocumentLiNavigation(documentLiElement, documentGroup, {
    contextVisibilityLevel: "full",
    previousDisabled: false,
    nextDisabled: false,
  });

  assert.equal(previousContextButton.attrs.disabled, undefined);
  assert.equal(nextContextButton.attrs.disabled, undefined);
});

test("createBacklinkDocumentListItemElement wires toggle and navigation events", () => {
  const calls = [];
  const listeners = {};
  const previousButton = {
    addEventListener(type, handler) {
      listeners[`previous:${type}`] = handler;
    },
  };
  const nextButton = {
    addEventListener(type, handler) {
      listeners[`next:${type}`] = handler;
    },
  };
  const toggleButton = {
    addEventListener(type, handler) {
      listeners[`toggle:${type}`] = handler;
    },
  };
  const previousContextButton = {
    addEventListener(type, handler) {
      listeners[`context-previous:${type}`] = handler;
    },
  };
  const nextContextButton = {
    addEventListener(type, handler) {
      listeners[`context-next:${type}`] = handler;
    },
  };
  const stateGroupElement = {
    addEventListener(type, handler) {
      listeners[`context-state-group:${type}`] = handler;
    },
  };
  const breadcrumbElement = {
    addEventListener(type, handler) {
      listeners[`breadcrumb:${type}`] = handler;
    },
  };
  const documentLiElement = {
    classList: { add() {} },
    attrs: {},
    innerHTML: "",
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    addEventListener(type, handler) {
      if (!listeners[type]) {
        listeners[type] = [];
      }
      listeners[type].push(handler);
    },
    querySelector(selector) {
      if (selector === ".b3-list-item__toggle") return toggleButton;
      if (selector === ".previous-backlink-icon") return previousButton;
      if (selector === ".next-backlink-icon") return nextButton;
      if (selector === ".backlink-context-step-button.previous") {
        return previousContextButton;
      }
      if (selector === ".backlink-context-step-button.next") {
        return nextContextButton;
      }
      if (selector === ".backlink-context-state-group") {
        return stateGroupElement;
      }
      if (selector === ".backlink-breadcrumb-row") {
        return breadcrumbElement;
      }
      return null;
    },
  };

  const appended = [];
  const created = createBacklinkDocumentListItemElement({
    documentGroup: {
      documentId: "doc-a",
      documentName: "Document A",
      progressText: "1/2",
      activeBacklink: {
        backlinkBlock: {
          id: "block-a",
          content: "content-a",
        },
      },
    },
    parentElement: {
      append(node) {
        appended.push(node);
      },
    },
    documentRef: {
      createElement() {
        return documentLiElement;
      },
    },
    onDocumentClick: () => calls.push("document-click"),
    onMouseDown: () => calls.push("mousedown"),
    onContextMenu: () => calls.push("contextmenu"),
    onToggle: () => calls.push("toggle"),
    onNavigate: (_, direction) => calls.push(direction),
    onStepContextLevel: (_, direction) => calls.push(`context-${direction}`),
    onBreadcrumbNavigate: (_, blockId) => calls.push(`breadcrumb:${blockId}`),
    contextControlState: {
      contextVisibilityLevel: "core",
      levelLabel: "核心",
    },
  });

  listeners.mousedown[0]({
    button: 0,
  });
  listeners.click[0]({});
  listeners.contextmenu[0]({});
  listeners["toggle:click"]({
    preventDefault() {},
    stopPropagation() {},
  });
  listeners["previous:click"]({
    stopPropagation() {},
  });
  listeners["next:click"]({
    stopPropagation() {},
  });
  listeners["context-previous:click"]({
    preventDefault() {},
    stopPropagation() {},
    currentTarget: previousContextButton,
  });
  listeners["context-next:click"]({
    preventDefault() {},
    stopPropagation() {},
    currentTarget: nextContextButton,
  });
  listeners["context-state-group:click"]({
    preventDefault() {},
    stopPropagation() {},
    target: {
      closest(selector) {
        if (selector !== ".backlink-context-state") {
          return null;
        }
        return {
          getAttribute(name) {
            return name === "data-context-level" ? "extended" : null;
          },
        };
      },
    },
  });
  listeners["breadcrumb:click"]({
    preventDefault() {},
    stopPropagation() {},
    target: {
      closest(selector) {
        if (selector !== ".backlink-breadcrumb__item") {
          return null;
        }
        return {
          getAttribute(name) {
            return name === "data-node-id" ? "heading-1" : null;
          },
        };
      },
    },
  });

  assert.equal(created, documentLiElement);
  assert.equal(appended[0], documentLiElement);
  assert.equal(documentLiElement.attrs["data-node-id"], "doc-a");
  assert.equal(documentLiElement.attrs["data-backlink-block-id"], "block-a");
  assert.deepEqual(calls, [
    "mousedown",
    "document-click",
    "contextmenu",
    "toggle",
    "previous",
    "next",
    "context-previous",
    "context-next",
    "context-extended",
    "breadcrumb:heading-1",
  ]);
});

test("buildBacklinkDocumentListItemHtml marks the last breadcrumb item as current level", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: "Document A",
    breadcrumbItems: [
      { id: "heading-1", label: "二、Skills", clickable: true },
      { id: "heading-2", label: "1. Skills 是什么？", clickable: true },
    ],
  });

  assert.match(
    html,
    /data-node-id="heading-1"/,
  );
  assert.match(
    html,
    /backlink-breadcrumb__item--clickable backlink-breadcrumb__item--current" data-node-id="heading-2"/,
  );
  assert.doesNotMatch(html, /backlink-breadcrumb-row[^>]*title=/);
  assert.doesNotMatch(html, /backlink-breadcrumb__item[^>]*title=/);
  assert.match(html, /backlink-breadcrumb__item ariaLabel[^>]*data-tooltip-encoding="none"/);
});

test("buildBacklinkDocumentListItemHtml renders match hint tag and tooltip when match is outside current level", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: "Document B",
    contextControlState: {
      contextVisibilityLevel: "core",
      levelLabel: "核心",
      isMatchHidden: true,
      matchSourceLabel: "后相邻块",
      matchSummaryText: "后相邻块：匹配关键词的上下文段落",
      matchTargetLevel: "nearby",
      budgetHint: "",
    },
  });

  assert.match(html, /backlink-context-match-hint/);
  assert.match(html, /data-target-level="nearby"/);
  assert.match(html, /后相邻块命中/);
  assert.match(html, /aria-label="后相邻块：匹配关键词的上下文段落"/);
  assert.doesNotMatch(html, /backlink-context-match-hint[^>]*title=/);
});

test("updateBacklinkDocumentLiNavigation updates match hint tag, target level, and visibility style", () => {
  const matchHintElement = {
    attrs: {},
    style: {},
    textContent: "",
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
  };
  const documentLiElement = {
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    querySelector(selector) {
      if (selector === ".backlink-context-match-hint") return matchHintElement;
      return null;
    },
  };

  updateBacklinkDocumentLiNavigation(
    documentLiElement,
    {
      progressText: "1/1",
      backlinks: [{}],
      activeBacklink: {
        backlinkBlock: { id: "block-b" },
      },
    },
    {
      contextVisibilityLevel: "core",
      levelLabel: "核心",
      isMatchHidden: true,
      matchSourceLabel: "列表子级",
      matchSummaryText: "列表子级：命中子项描述",
      matchTargetLevel: "nearby",
    },
  );

  assert.equal(matchHintElement.attrs["data-target-level"], "nearby");
  assert.equal(matchHintElement.attrs["aria-label"], "列表子级：命中子项描述");
  assert.equal(matchHintElement.attrs["data-tooltip-encoding"], "none");
  assert.equal(matchHintElement.attrs["title"], undefined);
  assert.equal(matchHintElement.textContent, "列表子级命中");
  assert.equal(matchHintElement.style.display, "");

  // 当档位切换到已覆盖命中的层级时，隐藏提示
  updateBacklinkDocumentLiNavigation(
    documentLiElement,
    {
      progressText: "1/1",
      backlinks: [{}],
      activeBacklink: {
        backlinkBlock: { id: "block-b" },
      },
    },
    {
      contextVisibilityLevel: "nearby",
      levelLabel: "近邻",
      isMatchHidden: false,
      matchSourceLabel: "",
      matchSummaryText: "",
      matchTargetLevel: "",
    },
  );

  assert.equal(matchHintElement.style.display, "none");
});

test("createBacklinkDocumentListItemElement wires match hint click to switch to target level", () => {
  const calls = [];
  const listeners = {};
  const matchHintButton = {
    getAttribute(name) {
      return name === "data-target-level" ? "nearby" : null;
    },
    addEventListener(type, handler) {
      listeners[`match-hint:${type}`] = handler;
    },
  };
  const documentLiElement = {
    classList: { add() {} },
    attrs: {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    querySelector(selector) {
      if (selector === ".backlink-context-match-hint") return matchHintButton;
      return null;
    },
    addEventListener() {},
  };

  createBacklinkDocumentListItemElement({
    documentGroup: {
      documentId: "doc-x",
      documentName: "Document X",
    },
    onStepContextLevel: (el, level) => calls.push(`step:${level}`),
    contextControlState: {
      isMatchHidden: true,
      matchSourceLabel: "后相邻块",
      matchTargetLevel: "nearby",
    },
    documentRef: {
      createElement: () => documentLiElement,
    },
  });

  listeners["match-hint:click"]({
    preventDefault() {},
    stopPropagation() {},
    currentTarget: matchHintButton,
  });

  assert.deepEqual(calls, ["step:nearby"]);
});

test("buildBacklinkDocumentListItemHtml omits tooltip attributes when documentName is empty", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: "",
  });

  assert.match(html, /<span class="b3-list-item__text">\s*<\/span>/);
  assert.doesNotMatch(html, /b3-list-item__text[^>]*aria-label/);
  assert.doesNotMatch(html, /b3-list-item__text[^>]*title/);
  assert.doesNotMatch(html, /b3-list-item__text[^>]*ariaLabel/);
});

test("buildBacklinkDocumentListItemHtml escapes special characters in documentName tooltip attributes", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: 'Doc "Special" <Tag> & \'Quote\'',
  });

  assert.match(
    html,
    /aria-label="Doc &quot;Special&quot; &lt;Tag&gt; &amp; &#39;Quote&#39;"/,
  );
  assert.doesNotMatch(html, /b3-list-item__text[^>]*title=/);
  assert.match(html, /data-position="parentE"/);
  assert.match(html, /data-tooltip-encoding="none"/);
  assert.match(html, /data-delay="200"/);
  assert.match(html, /class="b3-list-item__text ariaLabel"/);
});

test("updateBacklinkDocumentLiNavigation removes tooltip attributes when documentName is empty", () => {
  const textElement = {
    attrs: {
      "aria-label": "Old Title",
      title: "Old Title",
      "data-position": "parentE",
      "data-tooltip-encoding": "none",
    },
    classList: {
      items: new Set(["ariaLabel"]),
      add(name) {
        this.items.add(name);
      },
      remove(name) {
        this.items.delete(name);
      },
      contains(name) {
        return this.items.has(name);
      },
    },
    textContent: "",
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };
  const documentLiElement = {
    setAttribute() {},
    querySelector(selector) {
      if (selector === ".b3-list-item__text") return textElement;
      return null;
    },
  };

  updateBacklinkDocumentLiNavigation(documentLiElement, {
    documentName: "",
    progressText: "1/1",
    backlinks: [{}],
    activeBacklink: {
      backlinkBlock: { id: "block-b" },
      blockPaths: [],
    },
  });

  assert.equal(textElement.attrs["aria-label"], undefined);
  assert.equal(textElement.attrs.title, undefined);
  assert.equal(textElement.attrs["data-position"], undefined);
  assert.equal(textElement.attrs["data-tooltip-encoding"], undefined);
  assert.equal(textElement.classList.contains("ariaLabel"), false);
});

test("buildBacklinkDocumentListItemHtml escapes HTML characters in documentName text", () => {
  const html = buildBacklinkDocumentListItemHtml({
    documentName: 'Doc <script> & "Name"',
    progressText: "1/1",
  });

  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Doc &lt;script&gt; &amp; &quot;Name&quot;/);
});
