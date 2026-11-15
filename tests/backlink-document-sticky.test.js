import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("backlink-filter-panel-page.css: 文档卡片解除 overflow 限制，支持文档标题和控制栏吸顶", () => {
  const cssPath = path.resolve(__dirname, "../src/components/panel/backlink-filter-panel-page.css");
  const cssContent = fs.readFileSync(cssPath, "utf-8");

  // 1. backlink-card 不得包含 overflow: hidden，以保证子元素 position: sticky 在滚动视口生效
  const cardMatch = cssContent.match(/\.backlink-panel__area \.backlink-card\s*\{([^}]+)\}/);
  assert.ok(cardMatch, "必须包含 .backlink-panel__area .backlink-card 规则");
  assert.doesNotMatch(
    cardMatch[1],
    /overflow\s*:\s*hidden/,
    ".backlink-card 不得设置 overflow: hidden，否则阻断 sticky 吸顶",
  );

  // 2. list-item__document-name 必须声明 position: sticky 与 top: 0
  const headerMatch = cssContent.match(/\.backlink-panel__area \.list-item__document-name\s*\{([^}]+)\}/);
  assert.ok(headerMatch, "必须包含 .backlink-panel__area .list-item__document-name 规则");
  assert.match(
    headerMatch[1],
    /position\s*:\s*sticky/,
    ".list-item__document-name 必须使用 position: sticky",
  );
  assert.match(
    headerMatch[1],
    /top\s*:\s*0/,
    ".list-item__document-name 的 top 必须为 0（紧贴滚动列表视口顶沿）",
  );
  assert.match(
    headerMatch[1],
    /z-index\s*:\s*10/,
    ".list-item__document-name 必须设置 z-index: 10（高于编辑器内部悬浮块标与正文块，避免文字穿透重叠）",
  );
  assert.match(
    cssContent,
    /\.backlink-panel__area \.list-item__document-name:hover[^{]*\{[^}]*background-color\s*:\s*var\(--b3-theme-surface\)\s*!important/,
    "hover 态必须保留实心表面背景色，防止思源全局半透明覆盖导致穿透",
  );

  // 3. 全局顶栏 z-index 为 20，高于文档卡片头部的 z-index: 10
  const panelHeaderMatch = cssContent.match(/\.backlink-panel__area \.backlink-panel__header\s*\{([^}]+)\}/);
  assert.ok(panelHeaderMatch, "必须包含 .backlink-panel__area .backlink-panel__header 规则");
  assert.match(
    panelHeaderMatch[1],
    /z-index\s*:\s*20/,
    "全局顶栏 z-index 应为 20",
  );
});

test("index.scss: 协同声明 .list-item__document-name 的 sticky 定位与层级", () => {
  const scssPath = path.resolve(__dirname, "../src/index.scss");
  const scssContent = fs.readFileSync(scssPath, "utf-8");

  const match = scssContent.match(/div\.backlink-panel__area \.sy__backlink \.list-item__document-name\s*\{([^}]+)\}/);
  assert.ok(match, "必须包含 .list-item__document-name 规则");
  assert.match(match[1], /position\s*:\s*sticky/);
  assert.match(match[1], /top\s*:\s*0/);
  assert.match(match[1], /z-index\s*:\s*10/);
  assert.match(match[1], /margin\s*:\s*0/);
});

test("backlink-panel-dock-container: 侧栏采用顶栏固定、列表独立滚动的 Flex 标准布局", () => {
  const cssPath = path.resolve(__dirname, "../src/components/panel/backlink-filter-panel-page.css");
  const cssContent = fs.readFileSync(cssPath, "utf-8");

  assert.match(cssContent, /\.backlink-panel-dock-host/);
  assert.match(cssContent, /\.backlink-panel-dock-container\s*\{[^}]*height\s*:\s*100%/);
  assert.match(cssContent, /\.backlink-panel-dock-container \.backlinkList\s*\{[^}]*overflow-y\s*:\s*auto/);
  assert.match(cssContent, /\.backlink-panel-dock-container \.backlink-panel__header\s*\{[^}]*flex-shrink\s*:\s*0/);
  assert.match(cssContent, /\.backlink-panel-dock-container \.sy__backlink > \.fn__flex-1\s*\{[^}]*overflow\s*:\s*visible/);
});

test("DockServices.ts: 挂载 Dock 时为宿主容器注入 Flex 列布局与宿主类名", () => {
  const dockServicePath = path.resolve(__dirname, "../src/service/plugin/DockServices.ts");
  const dockServiceContent = fs.readFileSync(dockServicePath, "utf-8");

  assert.match(dockServiceContent, /this\.element\.classList\.add\("fn__flex-column", "backlink-panel-dock-host"\)/);
});

