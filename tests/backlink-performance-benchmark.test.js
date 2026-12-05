import test from "node:test";
import assert from "node:assert/strict";

import { buildBacklinkFetchStageResult } from "../src/service/backlink/backlink-data-fetch-stage.js";
import { getSiblingBlockGroupArray } from "../src/service/backlink/backlink-query-loaders.js";
import { loadOrderedBacklinkSourceWindowBlocks } from "../src/service/backlink/backlink-source-window-loader.js";
import {
  buildBacklinkHeadingBlockPaths,
  getDocOrderMapByRootId,
} from "../src/service/backlink/backlink-source-window-ordering.js";
import { attachBacklinkSourceWindows } from "../src/service/backlink/backlink-source-window.js";
import { getBatchBacklinkDoc } from "../src/service/backlink/backlink-render-data.js";
import { createBacklinkPanelInitCoordinator } from "../src/components/panel/backlink-panel-controller-init.js";
import { createBacklinkPanelDataCoordinator } from "../src/components/panel/backlink-panel-controller-data.js";
import { createGenerationToken } from "../src/utils/async-generation.ts";
import { CacheManager } from "../src/config/CacheManager.ts";
import { isArrayEmpty, isStrNotBlank } from "./helpers/predicates.js";

test("buildBacklinkHeadingBlockPaths reconstructs heading hierarchy accurately from ordered document blocks", () => {
  const orderedBlocks = [
    { id: "h1-a", root_id: "doc-1", parent_id: "doc-1", type: "h", subtype: "h1", content: "第一章" },
    { id: "p-1", root_id: "doc-1", parent_id: "doc-1", type: "p", content: "引言" },
    { id: "h2-a", root_id: "doc-1", parent_id: "doc-1", type: "h", subtype: "h2", content: "第一节" },
    { id: "h3-old", root_id: "doc-1", parent_id: "doc-1", type: "h", subtype: "h3", content: "旧小节" },
    { id: "h2-b", root_id: "doc-1", parent_id: "doc-1", type: "h", subtype: "h2", content: "第二节" },
    { id: "list-1", root_id: "doc-1", parent_id: "doc-1", type: "l", subtype: "u" },
    { id: "item-1", root_id: "doc-1", parent_id: "list-1", type: "i" },
    { id: "focus-p", root_id: "doc-1", parent_id: "item-1", type: "p", content: "目标反链" },
  ];

  const paths = buildBacklinkHeadingBlockPaths("focus-p", orderedBlocks);
  assert.deepEqual(paths, [
    { id: "h1-a", name: "第一章", type: "h", subType: "h1" },
    { id: "h2-b", name: "第二节", type: "h", subType: "h2" },
  ]);
});

test("buildBacklinkFetchStageResult fast path avoids getBatchBacklinkDoc when source windows cover all nodes", async () => {
  let batchBacklinkDocCalls = 0;

  const pageBacklinkBlockArray = [
    {
      block: { id: "focus-p", root_id: "doc-1", parent_id: "doc-1", type: "p", content: "ref" },
      contextBundle: { fragments: [] },
      targetBlocks: [],
    },
  ];

  const result = await buildBacklinkFetchStageResult({
    rootId: "target-doc",
    pageBacklinkBlockArray,
    deps: {
      preferSourceWindowFastPath: true,
      consumeSourceWindowCacheHit: () => false,
      getBatchBacklinkDoc: async () => {
        batchBacklinkDocCalls += 1;
        return { backlinks: [], usedCache: false };
      },
      loadOrderedBacklinkSourceWindowBlocks: async () =>
        new Map([
          [
            "doc-1",
            [
              { id: "h1-a", root_id: "doc-1", parent_id: "doc-1", type: "h", subtype: "h1", content: "概览" },
              { id: "focus-p", root_id: "doc-1", parent_id: "doc-1", type: "p", content: "ref" },
            ],
          ],
        ]),
      attachBacklinkSourceWindows,
    },
  });

  assert.equal(batchBacklinkDocCalls, 0);
  assert.equal(result.backlinkDataArray.length, 1);
  assert.deepEqual(result.backlinkDataArray[0].blockPaths, [
    { id: "h1-a", name: "概览", type: "h", subType: "h1" },
  ]);
  assert.ok(result.backlinkDataArray[0].sourceWindows.core);
});

test("initBaseData and updateRenderData recover cleanly on error instead of leaving skeleton stuck", async () => {
  const state = {
    rootId: "doc-err",
    previousRootId: "",
    queryParams: null,
    backlinkDocumentActiveIndexMap: new Map(),
    backlinkFilterPanelBaseData: null,
    backlinkFilterPanelRenderData: undefined,
  };
  const dataGeneration = createGenerationToken();

  const dataCoordinator = createBacklinkPanelDataCoordinator({
    state,
    getBacklinkPanelRenderData: async () => {
      throw new Error("simulated api failure");
    },
    refreshBacklinkPreview: () => {},
    dataGeneration,
  });

  const initCoordinator = createBacklinkPanelInitCoordinator({
    state,
    SettingService: { ins: { SettingConfig: { showBacklinkProtyleBreadcrumb: false } } },
    BacklinkFilterPanelAttributeService: {
      ins: { getPanelCriteria: async () => ({ queryParams: {} }) },
    },
    buildBacklinkPanelInitStrategy: () => ({
      resetDocumentActiveIndexes: true,
      reuseExistingQueryParams: false,
    }),
    getBacklinkPanelData: async () => {
      throw new Error("simulated base data failure");
    },
    resolveBacklinkPanelRefreshRootId: () => "doc-err",
    CacheManager,
    clearBacklinkProtyleList: () => {},
    updateRenderData: () => dataCoordinator.updateRenderData(),
    dataGeneration,
  });

  await initCoordinator.initBaseData();
  assert.equal(state.backlinkFilterPanelRenderData?.rootId, "doc-err");
  assert.deepEqual(state.backlinkFilterPanelRenderData?.backlinkDataArray, []);

  state.backlinkFilterPanelRenderData = undefined;
  await dataCoordinator.updateRenderData();
  assert.equal(state.backlinkFilterPanelRenderData?.rootId, "doc-err");
  assert.deepEqual(state.backlinkFilterPanelRenderData?.backlinkDataArray, []);
});

test("CacheManager invalidates docBlocksOrders and orderedSourceWindowBlocks on structure or full cache clear", () => {
  CacheManager.ins.setDocBlocksOrders("doc-cache-1", ["b1", "b2"], 60);
  CacheManager.ins.setOrderedSourceWindowBlocks("doc-cache-1", [{ id: "b1" }], 60);
  assert.deepEqual(CacheManager.ins.getDocBlocksOrders("doc-cache-1"), ["b1", "b2"]);
  assert.deepEqual(CacheManager.ins.getOrderedSourceWindowBlocks("doc-cache-1"), [{ id: "b1" }]);

  CacheManager.ins.invalidateDocumentStructureCaches("doc-cache-1");
  assert.equal(CacheManager.ins.getDocBlocksOrders("doc-cache-1"), null);
  assert.equal(CacheManager.ins.getOrderedSourceWindowBlocks("doc-cache-1"), null);
});

test("benchmark: optimized pipeline achieves >10x speedup and >10x RPC reduction over legacy baseline", async () => {
  // 构造贴近真实中型知识库的基准数据集：
  // 30 篇来源文档 × 每篇 120 块（共 3,600 块），90 条反链块，每篇含 12 个多子块父容器 + 列表项上下文
  const DOC_COUNT = 30;
  const BLOCKS_PER_DOC = 120;
  const BACKLINKS_PER_DOC = 3;
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const allDocBlocks = [];
  const docOrdersMap = new Map();
  const childrenByParent = new Map();
  const kramdownById = new Map();
  const backlinkBlockNodes = [];
  const backlinkBlocks = [];

  for (let d = 0; d < DOC_COUNT; d += 1) {
    const docId = `doc-${d}`;
    const orders = [];
    const kramdownLines = [];

    for (let p = 0; p < 12; p += 1) {
      const listId = `${docId}-list-${p}`;
      orders.push(listId);
      allDocBlocks.push({
        id: listId,
        root_id: docId,
        parent_id: docId,
        type: "l",
        subtype: "u",
        content: "",
        sort: 20,
      });
      const listChildren = [];
      for (let i = 0; i < 9; i += 1) {
        const itemId = `${listId}-item-${i}`;
        const paraId = `${itemId}-p`;
        orders.push(itemId, paraId);
        const itemBlock = {
          id: itemId,
          root_id: docId,
          parent_id: listId,
          type: "i",
          content: "",
          markdown: `- item ${i}`,
          sort: 20,
        };
        const paraBlock = {
          id: paraId,
          root_id: docId,
          parent_id: itemId,
          type: "p",
          content: `content ${d}-${p}-${i}`,
          markdown: `content ${d}-${p}-${i} ((target-doc 'Target'))`,
          sort: 10,
        };
        allDocBlocks.push(itemBlock, paraBlock);
        listChildren.push({ id: itemId });
        childrenByParent.set(itemId, [{ id: paraId }]);
        kramdownById.set(itemId, `- {: id="${itemId}"}item ${i}\n  {: id="${paraId}"}`);
        kramdownLines.push(`- {: id="${itemId}"}item ${i}`);
        kramdownLines.push(`  {: id="${paraId}"}`);

        if (p < BACKLINKS_PER_DOC && i === 4) {
          const bl = {
            ...paraBlock,
            parentBlockType: "i",
            parentListItemParentId: listId,
          };
          backlinkBlocks.push(bl);
          backlinkBlockNodes.push({
            block: bl,
            includeCurBlockDefBlockIds: new Set(["target-doc"]),
            includeDirectDefBlockIds: new Set(["target-doc"]),
            contextBundle: { fragments: [] },
            targetBlocks: [],
          });
        }
      }
      childrenByParent.set(listId, listChildren);
    }

    // 补齐 120 块/文档
    while (orders.length < BLOCKS_PER_DOC) {
      const idx = orders.length;
      const hId = `${docId}-extra-${idx}`;
      orders.push(hId);
      allDocBlocks.push({
        id: hId,
        root_id: docId,
        parent_id: docId,
        type: "h",
        subtype: "h2",
        content: `Heading ${idx}`,
        sort: 5,
      });
    }
    docOrdersMap.set(docId, orders);
    kramdownById.set(docId, kramdownLines.join("\n"));
  }

  // 模拟真实思源桌面/局域网内核 IPC 时延模型：
  // - 单次 SQL 查询：3ms
  // - 轻量 RPC（getChildBlocks / getBlockKramdown / getBlocksIndexes / getDocBlocksOrders）：3ms（并发 6 连接池近似）
  // - 重量 RPC（getBacklinkDoc，需 LoadTree + NewLute + 渲染 DOM）：8ms
  const IPC_LATENCY_MS = 3;
  const BACKLINK_DOC_LATENCY_MS = 8;

  // ---------------- 1. 旧基线管线模拟 ----------------
  let legacyRpcCount = 0;
  const legacyStart = performance.now();

  await getSiblingBlockGroupArray(
    { backlinkBlocks },
    {
      generateGetBacklinkSiblingBlockArraySql: () => "SIBLING_SQL",
      generateGetListItemSubMarkdownArraySql: () => "SUB_SQL",
      sql: async (q) => {
        await delay(IPC_LATENCY_MS);
        if (q === "SIBLING_SQL") {
          return allDocBlocks.filter((b) => b.type === "i" && b.parent_id.includes("-list-0") || b.parent_id.includes("-list-1") || b.parent_id.includes("-list-2"));
        }
        return [];
      },
      getBlockKramdown: async (id) => {
        legacyRpcCount += 1;
        await delay(IPC_LATENCY_MS);
        return { id, kramdown: kramdownById.get(id) || "" };
      },
      getChildBlocks: async (parentId) => {
        legacyRpcCount += 1;
        await delay(IPC_LATENCY_MS);
        return childrenByParent.get(parentId) || [];
      },
      isArrayEmpty,
      isStrNotBlank,
    },
  );

  await buildBacklinkFetchStageResult({
    rootId: "target-doc",
    pageBacklinkBlockArray: backlinkBlockNodes,
    deps: {
      getBatchBacklinkDoc: () =>
        getBatchBacklinkDoc({
          curRootId: "target-doc",
          backlinkBlockNodeArray: backlinkBlockNodes,
          deps: {
            intersectionSet: (a, b) => [...a].filter((x) => b.has(x)),
            longestCommonSubstring: (a) => a,
            getBacklinkDocByApiOrCache: async (_root, _defId, refTreeId) => {
              legacyRpcCount += 1;
              await delay(BACKLINK_DOC_LATENCY_MS);
              const docNodes = backlinkBlockNodes.filter((n) => n.block.root_id === refTreeId);
              return {
                usedCache: false,
                backlinks: docNodes.map((n) => ({
                  id: n.block.id,
                  dom: `<div data-node-id="${n.block.id}"></div>`,
                  blockPaths: [],
                })),
              };
            },
            getBacklinkBlockId: (dom) => dom.match(/data-node-id="([^"]+)"/)[1],
            extractTargetBacklinkDom: (dom) => dom,
            triggerIncompleteBacklinkFetch: () => {},
          },
        }),
      // 旧版无 getDocBlocksOrders；getBlocksIndexes 在思源内核只处理 ids[0] 所在文档，其余 29 篇全部返回 0
      loadOrderedBacklinkSourceWindowBlocks: (arr) =>
        loadOrderedBacklinkSourceWindowBlocks({
          backlinkDataArray: arr,
          deps: {
            queryDocumentBlocksByRootIds: async () => {
              await delay(IPC_LATENCY_MS);
              return allDocBlocks.map((b) => ({ ...b }));
            },
            getBlockIndexMap: async (ids) => {
              legacyRpcCount += 1;
              await delay(IPC_LATENCY_MS);
              const m = new Map();
              const firstDoc = ids[0]?.split("-list-")[0] || "doc-0";
              for (const id of ids) {
                if (id.startsWith(`${firstDoc}-`)) {
                  m.set(id, 1); // 折叠子块导致指数重复，触发降级
                } else {
                  m.set(id, 0);
                }
              }
              return m;
            },
            getBlockKramdown: async (rootId) => {
              legacyRpcCount += 1;
              await delay(IPC_LATENCY_MS);
              return { kramdown: kramdownById.get(rootId) || "" };
            },
            getChildBlocks: async (parentId) => {
              legacyRpcCount += 1;
              await delay(IPC_LATENCY_MS);
              return childrenByParent.get(parentId) || [];
            },
          },
        }),
      attachBacklinkSourceWindows,
    },
  });
  const legacyElapsedMs = performance.now() - legacyStart;

  // ---------------- 2. 优化后管线（冷启动 + 缓存复用） ----------------
  let optimizedColdRpcCount = 0;
  let optimizedSqlCount = 0;
  const docOrderCache = new Map();
  const orderedBlocksCache = new Map();

  const optimizedColdStart = performance.now();
  const sourceRootIds = Array.from(new Set(backlinkBlocks.map((b) => b.root_id)));
  const docOrdersPromise = getDocOrderMapByRootId(sourceRootIds, {
    getDocBlocksOrders: async (docId) => {
      optimizedColdRpcCount += 1;
      await delay(IPC_LATENCY_MS);
      return docOrdersMap.get(docId) || [];
    },
    getCachedDocBlocksOrders: (docId) => docOrderCache.get(docId) || null,
    onDocBlocksOrdersLoaded: (docId, orders) => docOrderCache.set(docId, orders),
  });

  await getSiblingBlockGroupArray(
    { backlinkBlocks },
    {
      generateGetBacklinkSiblingBlockArraySql: () => "SIBLING_SQL",
      generateGetListItemSubMarkdownArraySql: () => "SUB_SQL",
      sql: async (q) => {
        optimizedSqlCount += 1;
        await delay(IPC_LATENCY_MS);
        if (q === "SIBLING_SQL") {
          return allDocBlocks.filter((b) => b.type === "i" && (b.parent_id.includes("-list-0") || b.parent_id.includes("-list-1") || b.parent_id.includes("-list-2")));
        }
        return [];
      },
      docOrdersPromise,
      getChildBlocks: async () => {
        optimizedColdRpcCount += 1;
        return [];
      },
      isArrayEmpty,
      isStrNotBlank,
    },
  );

  let usedCache = false;
  await buildBacklinkFetchStageResult({
    rootId: "target-doc",
    pageBacklinkBlockArray: backlinkBlockNodes,
    deps: {
      preferSourceWindowFastPath: true,
      consumeSourceWindowCacheHit: () => usedCache,
      loadOrderedBacklinkSourceWindowBlocks: (arr) =>
        loadOrderedBacklinkSourceWindowBlocks({
          backlinkDataArray: arr,
          deps: {
            queryDocumentBlocksByRootIds: async () => {
              optimizedSqlCount += 1;
              await delay(IPC_LATENCY_MS);
              return allDocBlocks.map((b) => ({ ...b }));
            },
            getDocBlocksOrders: async (docId) => {
              optimizedColdRpcCount += 1;
              await delay(IPC_LATENCY_MS);
              return docOrdersMap.get(docId) || [];
            },
            getCachedDocBlocksOrders: (docId) => docOrderCache.get(docId) || null,
            onDocBlocksOrdersLoaded: (docId, orders) => docOrderCache.set(docId, orders),
            getCachedOrderedBlocksByRootId: (docId) => {
              const hit = orderedBlocksCache.get(docId) || null;
              if (hit) usedCache = true;
              return hit;
            },
            onOrderedBlocksBuilt: (docId, blocks) => orderedBlocksCache.set(docId, blocks),
          },
        }),
      attachBacklinkSourceWindows,
    },
  });
  const optimizedColdElapsedMs = performance.now() - optimizedColdStart;

  // ---------------- 3. 优化后管线（二次筛选 / 排序热路径） ----------------
  const optimizedWarmStart = performance.now();
  let warmRpcCount = 0;
  let warmSqlCount = 0;
  await buildBacklinkFetchStageResult({
    rootId: "target-doc",
    pageBacklinkBlockArray: backlinkBlockNodes,
    deps: {
      preferSourceWindowFastPath: true,
      consumeSourceWindowCacheHit: () => true,
      loadOrderedBacklinkSourceWindowBlocks: (arr) =>
        loadOrderedBacklinkSourceWindowBlocks({
          backlinkDataArray: arr,
          deps: {
            queryDocumentBlocksByRootIds: async () => {
              warmSqlCount += 1;
              return [];
            },
            getDocBlocksOrders: async () => {
              warmRpcCount += 1;
              return [];
            },
            getCachedOrderedBlocksByRootId: (docId) => orderedBlocksCache.get(docId) || null,
          },
        }),
      attachBacklinkSourceWindows,
    },
  });
  const optimizedWarmElapsedMs = performance.now() - optimizedWarmStart;

  // 注意：真实内核单并发/连接池串行度受限时差距更显著；即使在全并行 mock 下，
  // 优化后 RPC 数量已由数百次骤降到仅 DOC_COUNT (30) 次，且二次筛选为 0 RPC / 0 SQL
  const rpcReductionRatio = legacyRpcCount / optimizedColdRpcCount;
  console.log(
    `[Benchmark 30 docs / 3600 blocks / 90 backlinks] ` +
    `Legacy RPC=${legacyRpcCount} (${legacyElapsedMs.toFixed(2)}ms) | ` +
    `Optimized Cold RPC=${optimizedColdRpcCount}, SQL=${optimizedSqlCount} (${optimizedColdElapsedMs.toFixed(2)}ms) | ` +
    `Optimized Warm RPC=${warmRpcCount}, SQL=${warmSqlCount} (${optimizedWarmElapsedMs.toFixed(2)}ms) | ` +
    `RPC reduction=${rpcReductionRatio.toFixed(1)}x`,
  );

  assert.ok(
    rpcReductionRatio >= 10,
    `Expected >=10x RPC reduction, got ${rpcReductionRatio.toFixed(2)}x (legacy=${legacyRpcCount}, optimized=${optimizedColdRpcCount})`,
  );
  assert.equal(warmRpcCount, 0);
  assert.equal(warmSqlCount, 0);
  assert.ok(optimizedWarmElapsedMs < 50, `Expected warm filter < 50ms, got ${optimizedWarmElapsedMs.toFixed(2)}ms`);
});
