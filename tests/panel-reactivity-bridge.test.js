import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformWithEsbuild } from "vite";
import { compile } from "svelte/compiler";

/**
 * 响应式桥接编译产物断言：
 * backlink-filter-panel-page.svelte 的 state 对象（get/set 访问器）是控制器与
 * Svelte 之间的状态总线，setter 是否产生 $$invalidate 取决于对应变量是否被
 * 模板 / 响应式语句引用——这一区别在源码中不可见，是隐式状态机的核心风险点。
 * 本测试用真实编译产物锁定该契约，防止新增字段时静默踩坑。
 */

const SVELTE_SOURCE_PATH = new URL(
  "../src/components/panel/backlink-filter-panel-page.svelte",
  import.meta.url,
);

// 必须产生 invalidation 的桥接字段：被模板或响应式语句引用
const INVALIDATING_FIELDS = [
  "rootId",
  "focusBlockId",
  "previousRootId",
  "backlinkULElement",
  "backlinkFilterPanelRenderData",
  "queryParams",
  "backlinkGlobalContextVisibilityLevel",
  "panelBacklinkViewExpand",
  "displayHintPanelBaseDataCacheUsage",
  "displayHintBacklinkBlockCacheUsage",
  "showBacklinkProtyleBreadcrumb",
  "showReferencedTargetBlock",
];

// 纯 JS 侧字段（模板 / 响应式语句未引用）：setter 不产生 invalidation 属预期行为
const NON_INVALIDATING_FIELDS = [
  "defalutEditors",
  "inputChangeTimeoutId",
  // backlinkFilterPanelBaseData / backlinkDocumentGroupArray 仅被控制器经 getter 读取，
  // UI 更新由 backlinkFilterPanelRenderData 的新对象赋值捎带驱动
  "backlinkFilterPanelBaseData",
  "backlinkProtyleItemFoldMap",
  "backlinkProtyleHeadingExpandMap",
  "backlinkDocumentEditorMap",
  "backlinkDocumentGroupArray",
];

async function compileComponentJs() {
  const source = readFileSync(SVELTE_SOURCE_PATH, "utf8");
  const scriptMatch = source.match(/<script[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "未找到组件 script 块");
  // 先剥离 TS 再交给 svelte 编译器（与 vite 构建管线等价的转换）；
  // transformWithEsbuild 按扩展名推断 loader 且为异步 API，此处用 .ts 文件名
  const { code: scriptJs } = await transformWithEsbuild(scriptMatch[1], "backlink-filter-panel-page.ts");
  const jsSource = "<script>" + scriptJs + "</script>" + source.slice(scriptMatch[0].length);
  return compile(jsSource, { generate: "dom" }).js.code;
}

function extractSetterBody(componentJs, field) {
  const startMarker = `set ${field}(value) {`;
  const startIndex = componentJs.indexOf(startMarker);
  if (startIndex < 0) {
    return null;
  }
  const endMarker = "\n\t\t},";
  const endIndex = componentJs.indexOf(endMarker, startIndex);
  return componentJs.slice(startIndex + startMarker.length, endIndex);
}

test("编译产物：模板/响应式引用的桥接字段 setter 必须产生 $$invalidate", async () => {
  const componentJs = await compileComponentJs();

  for (const field of INVALIDATING_FIELDS) {
    const setterBody = extractSetterBody(componentJs, field);
    assert.ok(setterBody !== null, `state 对象缺少 ${field} 的 setter`);
    assert.match(
      setterBody,
      /\$\$invalidate/,
      `桥接字段 ${field} 被 UI 引用，其 setter 必须触发 Svelte invalidation`,
    );
  }
});

test("编译产物：纯 JS 侧字段 setter 不产生 $$invalidate（记录在案的预期例外）", async () => {
  const componentJs = await compileComponentJs();

  for (const field of NON_INVALIDATING_FIELDS) {
    const setterBody = extractSetterBody(componentJs, field);
    assert.ok(setterBody !== null, `state 对象缺少 ${field} 的 setter`);
    assert.doesNotMatch(
      setterBody,
      /\$\$invalidate/,
      `若 ${field} 开始被模板/响应式语句引用，应把它移入 INVALIDATING_FIELDS`,
    );
  }
});

test("编译产物：筛选条件持久化语句必须位于 $$.update 循环内（有依赖守卫、可重复执行）", async () => {
  const componentJs = await compileComponentJs();
  const updateLoopIndex = componentJs.indexOf("$$.update = () => {");
  assert.ok(updateLoopIndex >= 0, "编译产物缺少 $$.update 响应式循环");

  const persistIndex = componentJs.indexOf("controller.updateLastCriteria()");
  assert.ok(persistIndex > updateLoopIndex,
    "updateLastCriteria 持久化语句必须带依赖（panelBacklinkViewExpand）参与 $$.update，" +
    "零依赖语句只会在初始化时执行一次（ queryParams 尚未加载即早退），导致条件持久化链路失效");
});
