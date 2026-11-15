import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("DockServices.ts: 默认停靠位置必须为 RightBottom，与思源原生反链一致以实现同分区替代", () => {
  const dockServicePath = path.resolve(__dirname, "../src/service/plugin/DockServices.ts");
  const content = fs.readFileSync(dockServicePath, "utf-8");

  // 1. DEFAULT_BACKLINK_DOCK_CONFIG 必须显式声明 position: "RightBottom"
  assert.match(
    content,
    /position:\s*["']RightBottom["']\s*as\s*const/,
    "DEFAULT_BACKLINK_DOCK_CONFIG 的 position 必须为 RightBottom，确保与右下角常用面板（如文档助手、原生反链）同分区互斥切换",
  );

  // 2. 避免再次错误硬编码为 RightTop
  assert.doesNotMatch(
    content,
    /position:\s*["']RightTop["']/,
    "DEFAULT_BACKLINK_DOCK_CONFIG 不得使用 RightTop，否则会在右下角已有面板时触发跨分区联合展开（新增侧栏）",
  );

  // 3. 必须在 plugin.addDock 时展开 DEFAULT_BACKLINK_DOCK_CONFIG
  assert.match(
    content,
    /\.\.\.DEFAULT_BACKLINK_DOCK_CONFIG/,
    "addBacklinkPanelDock 必须解构应用 DEFAULT_BACKLINK_DOCK_CONFIG",
  );
});
