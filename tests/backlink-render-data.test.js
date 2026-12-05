import test from "node:test";
import assert from "node:assert/strict";

import {
  buildBacklinkContextBudgetHint,
  buildBacklinkVisibleSourceSummary,
  buildLegacyBacklinkSearchText,
  getBacklinkDocByApiOrCache,
  getBatchBacklinkDoc,
  isBacklinkBlockValid,
} from "../src/service/backlink/backlink-render-data.js";
import { isSetNotEmpty, matchKeywords } from "./helpers/predicates.js";

// isBacklinkBlockValid 两个用例的 deps 对象完全一致，抽为本地工厂避免逐字重复
function createIsValidDeps() {
  return {
    isSetNotEmpty,
    parseSearchSyntax: (value) => ({
      includeText: [value],
      excludeText: [],
      includeAnchor: [],
      excludeAnchor: [],
    }),
    getQueryStrByBlock: (block) => block?.markdown || "",
    getMarkdownAnchorTextArray: () => [],
    removeMarkdownRefBlockStyle: (markdown) => markdown,
    matchKeywords,
  };
}

test("buildLegacyBacklinkSearchText counts document markdown only once", () => {
  const result = buildLegacyBacklinkSearchText({
    selfMarkdown: "self",
    documentMarkdown: "document",
    parentMarkdown: "parent",
    headlineChildMarkdown: "headline",
    previousSiblingMarkdown: "prev",
    nextSiblingMarkdown: "next",
  });

  // 列表子块 Markdown（listItemChildMarkdown）已随 ListItemTreeNode 管线下线
  assert.equal(result, "selfdocumentparentheadlineprevnext");
  assert.equal(result.includes("documentdocument"), false);
});

test("buildBacklinkVisibleSourceSummary summarizes only the sources introduced at the current level", () => {
  const result = buildBacklinkVisibleSourceSummary({
    contextVisibilityLevel: "nearby",
    contextBundle: {
      visibleFragments: [
        { sourceType: "self", visibilityLevel: "core" },
        { sourceType: "document", visibilityLevel: "core" },
        { sourceType: "parent", visibilityLevel: "nearby" },
        { sourceType: "sibling_prev", visibilityLevel: "nearby" },
        { sourceType: "sibling_prev", visibilityLevel: "nearby" },
      ],
    },
  });

  assert.equal(result, "已显示：父级、前相邻块");
});

test("buildBacklinkVisibleSourceSummary prefers explanationFragments over legacy visibleFragments", () => {
  const result = buildBacklinkVisibleSourceSummary({
    contextVisibilityLevel: "nearby",
    contextBundle: {
      explanationFragments: [
        { sourceType: "self", visibilityLevel: "core" },
        { sourceType: "parent", visibilityLevel: "nearby" },
      ],
      visibleFragments: [
        { sourceType: "self", visibilityLevel: "core" },
        { sourceType: "sibling_prev", visibilityLevel: "nearby" },
      ],
    },
  });

  assert.equal(result, "已显示：父级");
});

test("buildBacklinkVisibleSourceSummary merges long source lists into a compact summary", () => {
  const result = buildBacklinkVisibleSourceSummary({
    contextVisibilityLevel: "nearby",
    contextBundle: {
      visibleFragments: [
        { sourceType: "parent", visibilityLevel: "nearby" },
        { sourceType: "child_headline", visibilityLevel: "nearby" },
        { sourceType: "child_list", visibilityLevel: "nearby" },
        { sourceType: "sibling_prev", visibilityLevel: "nearby" },
      ],
    },
  });

  assert.equal(result, "已显示：父级、标题子级等4类上下文");
});

test("buildBacklinkVisibleSourceSummary returns a dedicated full mode hint", () => {
  const result = buildBacklinkVisibleSourceSummary({
    contextVisibilityLevel: "full",
    contextBundle: {
      visibleFragments: [
        { sourceType: "self", visibilityLevel: "core" },
        { sourceType: "parent", visibilityLevel: "nearby" },
      ],
    },
  });

  assert.equal(result, "已进入全文模式");
});

test("buildBacklinkContextBudgetHint reports truncated preview state", () => {
  const result = buildBacklinkContextBudgetHint({
    contextVisibilityLevel: "nearby",
    contextBundle: {
      budgetSummary: {
        omittedFragmentCount: 2,
        truncated: true,
      },
    },
  });

  assert.equal(result, "部分上下文已裁剪，继续展开查看更多");
});

test("buildBacklinkContextBudgetHint stays hidden when not truncated or already full", () => {
  assert.equal(
    buildBacklinkContextBudgetHint({
      contextVisibilityLevel: "extended",
      contextBundle: {
        budgetSummary: {
          omittedFragmentCount: 0,
          truncated: false,
        },
      },
    }),
    "",
  );
  assert.equal(
    buildBacklinkContextBudgetHint({
      contextVisibilityLevel: "full",
      contextBundle: {
        budgetSummary: {
          omittedFragmentCount: 3,
          truncated: true,
        },
      },
    }),
    "",
  );
});

test("buildBacklinkContextBudgetHint reports source window fallback as an explicit degraded state", () => {
  const result = buildBacklinkContextBudgetHint({
    contextVisibilityLevel: "nearby",
    activeBacklink: {
      backlinkBlock: {
        id: "block-a",
      },
      sourceWindows: {},
    },
  });

  assert.equal(result, "原文上下文不可用，当前显示为降级结果");
});

test("buildBacklinkContextBudgetHint accepts extended source windows without requiring legacy sourceWindow fields", () => {
  const result = buildBacklinkContextBudgetHint({
    contextVisibilityLevel: "extended",
    activeBacklink: {
      backlinkBlock: {
        id: "block-a",
      },
      sourceWindows: {
        extended: {
          contextPlan: {
            bodyRange: {
              windowBlockIds: ["block-a"],
            },
          },
        },
      },
    },
  });

  assert.equal(result, "");
});

test("getBatchBacklinkDoc deduplicates backlink dom results without reordering api backlink order", async () => {
  const backlinkBlockNodeArray = [
    {
      block: { id: "block-a", parent_id: "parent-a", root_id: "doc-a", content: "Alpha" },
      includeCurBlockDefBlockIds: new Set(["def-a"]),
      includeDirectDefBlockIds: new Set(["def-a"]),
      contextBundle: {
        primaryMatchSourceType: "parent",
        matchSummaryList: ["父级：Alpha"],
      },
      parentListItemTreeNode: null,
    },
    {
      block: { id: "block-b", parent_id: "parent-b", root_id: "doc-b", content: "Beta" },
      includeCurBlockDefBlockIds: new Set(["def-b"]),
      includeDirectDefBlockIds: new Set(["def-b"]),
      contextBundle: {
        primaryMatchSourceType: "sibling_prev",
        matchSummaryList: ["前相邻块：Beta"],
      },
      parentListItemTreeNode: {
        includeChildIdArray: ["child-1"],
        excludeChildIdArray: ["child-2"],
      },
    },
  ];

  const result = await getBatchBacklinkDoc({
    curRootId: "current-doc",
    backlinkBlockNodeArray,
    deps: {
      intersectionSet: (setA, setB) => [...setA].filter((item) => setB.has(item)),
      longestCommonSubstring: (a) => a,
      getBacklinkDocByApiOrCache: async (_rootId, defId) => ({
        usedCache: defId === "def-a",
        backlinks:
          defId === "def-a"
            ? [
                { dom: "<div data-node-id='block-b'></div>" },
                { dom: "<div data-node-id='block-a'></div>" },
              ]
            : [
                { dom: "<div data-node-id='block-b'></div>" },
              ],
      }),
      getBacklinkBlockId: (dom) => dom.match(/data-node-id='([^']+)'/)[1],
      triggerIncompleteBacklinkFetch: () => {},
    },
  });

  assert.equal(result.usedCache, true);
  assert.deepEqual(
    result.backlinks.map((item) => item.backlinkBlock.id),
    ["block-b", "block-a"],
  );
  assert.equal(result.backlinks[1].contextBundle.primaryMatchSourceType, "parent");
  assert.equal(result.backlinks[0].contextBundle.matchSummaryList[0], "前相邻块：Beta");
});

test("getBatchBacklinkDoc maps list item container dom back to the nested backlink block", async () => {
  const backlinkBlockNodeArray = [
    {
      block: {
        id: "block-brand-text",
        parent_id: "item-brand",
        root_id: "doc-a",
        content: "品牌主色、辅色、渐变怎么用 skill",
      },
      includeCurBlockDefBlockIds: new Set(["def-skill"]),
      includeDirectDefBlockIds: new Set(["def-skill"]),
      contextBundle: {
        primaryMatchSourceType: "sibling_prev",
        matchSummaryList: ["前相邻块：近邻"],
      },
    },
  ];

  const result = await getBatchBacklinkDoc({
    curRootId: "current-doc",
    backlinkBlockNodeArray,
    deps: {
      intersectionSet: (setA, setB) => [...setA].filter((item) => setB.has(item)),
      longestCommonSubstring: (a) => a,
      getBacklinkDocByApiOrCache: async () => ({
        usedCache: false,
        backlinks: [
          {
            dom: "<div data-node-id='item-brand'><div data-node-id='block-brand-text'>品牌主色、辅色、渐变怎么用 skill</div><div data-node-id='blank-line'></div></div>",
          },
        ],
      }),
      getBacklinkBlockId: (dom) => dom.match(/data-node-id='([^']+)'/)[1],
      extractTargetBacklinkDom: (dom, blockId) => {
        const match = dom.match(
          new RegExp(`<div data-node-id='${blockId}'>[\\\\s\\\\S]*?</div>`),
        );
        return match ? match[0] : "";
      },
      triggerIncompleteBacklinkFetch: () => {},
    },
  });

  assert.equal(result.backlinks.length, 1);
  assert.equal(result.backlinks[0].backlinkBlock.id, "block-brand-text");
  assert.equal(
    result.backlinks[0].dom,
    "<div data-node-id='block-brand-text'>品牌主色、辅色、渐变怎么用 skill</div>",
  );
  assert.equal(result.backlinks[0].contextBundle.primaryMatchSourceType, "sibling_prev");
});

test("isBacklinkBlockValid matches keywords from sibling markdown", () => {
  const result = isBacklinkBlockValid(
    {
      backlinkKeywordStr: "sibling-hit",
      includeRelatedDefBlockIds: new Set(),
      excludeRelatedDefBlockIds: new Set(),
      includeDocumentIds: new Set(),
      excludeDocumentIds: new Set(),
      backlinkCurDocDefBlockType: "",
    },
    {
      block: { root_id: "doc-a", markdown: "self" },
      documentBlock: { markdown: "doc" },
      includeDirectDefBlockIds: new Set(),
      includeRelatedDefBlockIds: new Set(),
      includeParentDefBlockIds: new Set(),
      parentListItemTreeNode: null,
      dynamicAnchorMap: new Map(),
      staticAnchorMap: new Map(),
      parentMarkdown: "",
      headlineChildMarkdown: "",
      previousSiblingMarkdown: "sibling-hit",
      nextSiblingMarkdown: "",
    },
    createIsValidDeps(),
  );

  assert.equal(result, true);
});

test("isBacklinkBlockValid matches keywords from context fragments when available", () => {
  const backlinkBlockNode = {
    block: { root_id: "doc-a", markdown: "" },
    documentBlock: { markdown: "" },
    includeDirectDefBlockIds: new Set(),
    includeRelatedDefBlockIds: new Set(),
    includeParentDefBlockIds: new Set(),
    parentListItemTreeNode: null,
    dynamicAnchorMap: new Map(),
    staticAnchorMap: new Map(),
    parentMarkdown: "",
    headlineChildMarkdown: "",
    previousSiblingMarkdown: "",
    nextSiblingMarkdown: "",
    contextBundle: {
      fragments: [
        {
          sourceType: "sibling_prev",
          searchText: "fragment-hit",
          displayText: "fragment-hit",
          anchorText: "",
          searchable: true,
          matched: false,
          matchTypes: [],
          matchKeywords: [],
        },
      ],
      matchedFragments: [],
      matchSummaryList: [],
    },
  };
  const result = isBacklinkBlockValid(
    {
      backlinkKeywordStr: "fragment-hit",
      includeRelatedDefBlockIds: new Set(),
      excludeRelatedDefBlockIds: new Set(),
      includeDocumentIds: new Set(),
      excludeDocumentIds: new Set(),
      backlinkCurDocDefBlockType: "",
    },
    backlinkBlockNode,
    createIsValidDeps(),
  );

  assert.equal(result, true);
  assert.equal(backlinkBlockNode.contextBundle.matchedFragments.length, 1);
  assert.equal(backlinkBlockNode.contextBundle.primaryMatchSourceType, "sibling_prev");
  assert.equal(backlinkBlockNode.contextBundle.matchSummaryList.length, 1);
});

test("getBatchBacklinkDoc falls back defId to curRootId when definition block intersection is empty", async () => {
  const requestedQueries = [];
  const result = await getBatchBacklinkDoc({
    curRootId: "doc-root-123",
    backlinkBlockNodeArray: [
      {
        block: { id: "block-1", root_id: "ref-doc-1", content: "text", parent_id: "p-1" },
        includeCurBlockDefBlockIds: new Set(),
        includeDirectDefBlockIds: new Set(),
        contextBundle: null,
      },
    ],
    deps: {
      intersectionSet: (a, b) => [],
      longestCommonSubstring: (a, b) => a,
      getBacklinkDocByApiOrCache: async (curRootId, defId, refTreeId, keyword, containChildren) => {
        requestedQueries.push({ curRootId, defId, refTreeId });
        return {
          backlinks: [
            {
              id: "block-1",
              dom: '<div data-node-id="block-1">text</div>',
            },
          ],
          usedCache: false,
        };
      },
      getBacklinkBlockId: (dom) => "block-1",
      extractTargetBacklinkDom: () => null,
      triggerIncompleteBacklinkFetch: () => {},
    },
  });

  assert.equal(requestedQueries.length, 1);
  assert.equal(requestedQueries[0].defId, "doc-root-123");
  assert.equal(requestedQueries[0].refTreeId, "ref-doc-1");
  assert.equal(result.backlinks.length, 1);
});

test("getBacklinkDocByApiOrCache caches API result when cacheExpirationTime > 0 by default", async () => {
  const cachedData = [];
  const mockCacheManager = {
    ins: {
      getBacklinkDocApiData: () => null,
      setBacklinkDocApiData: (defId, refTreeId, keyword, backlinks, ttl) => {
        cachedData.push({ defId, refTreeId, keyword, backlinks, ttl });
      },
    },
  };
  const mockSettingService = {
    ins: {
      SettingConfig: {
        cacheAfterResponseMs: -1, // 默认未设耗时门槛
        cacheExpirationTime: 300,  // 默认有效缓存时间
      },
    },
  };

  const res = await getBacklinkDocByApiOrCache(
    "root-a",
    "def-a",
    "ref-tree-a",
    "",
    false,
    {
      CacheManager: mockCacheManager,
      SettingService: mockSettingService,
      getBacklinkDoc: async () => ({ backlinks: [{ id: "b-1" }] }),
    },
  );

  assert.equal(res.usedCache, false);
  assert.equal(res.backlinks.length, 1);
  assert.equal(cachedData.length, 1);
  assert.equal(cachedData[0].defId, "def-a");
  assert.equal(cachedData[0].ttl, 300);
});

test("getBacklinkDocByApiOrCache handles null or malformed API response safely without throwing", async () => {
  let cacheWritten = false;
  const res = await getBacklinkDocByApiOrCache(
    "root-a",
    "def-a",
    "ref-tree-a",
    "",
    false,
    {
      CacheManager: {
        ins: {
          getBacklinkDocApiData: () => null,
          setBacklinkDocApiData: () => {
            cacheWritten = true;
          },
        },
      },
      SettingService: {
        ins: {
          SettingConfig: {
            cacheAfterResponseMs: -1,
            cacheExpirationTime: 300,
          },
        },
      },
      getBacklinkDoc: async () => null,
    },
  );

  assert.deepEqual(res, { backlinks: [], usedCache: false });
  assert.equal(cacheWritten, false);
});

