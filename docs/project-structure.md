# 项目结构说明（Project Structure）

## 概览

`siyuan-backlink-manager`（思源笔记反链管家插件）支持在以下宿主容器中渲染和管理反向链接：

- **文档底部（Document Bottom）**与**闪卡底部（Flashcard Bottom）**
- **插件独立页签（Independent Tab）**
- **右侧栏停靠面板（Dock Panel）**

当前代码库按五层清晰分层，全部 `src/**/*.ts`、`src/**/*.js` 与 `src/**/*.svelte` 均已纳入 `tsconfig.json` 类型检查（`checkJs: true`）：

```text
public/
  i18n/                            中英文多语言词典（zh_CN.json / en_US.json）
src/
  index.ts                         插件生命周期入口与全局事件总线挂载
  index.scss                       全局样式与插件主题变量覆写
  styles/tokens.scss               UI 设计令牌（间距、圆角、字号等 CSS 变量）
  config/                          环境配置单例 (EnvConfig) 与缓存管理 (CacheManager)
  models/                          数据模型、默认设置结构、自定义 SVG 图标常量
  service/
    backlink/                      SQL 查询、上下文窗口裁剪、关键字筛选、渲染组装、素材吸收与撤销
    plugin/                        Document / Dock / Tab / TopBar 四类宿主集成与生命周期管理
    setting/                       插件设置持久化、预设解析与文档过滤条件属性存取
  components/
    dock/                          Dock 侧栏容器与文档切换协同
    panel/                         反链面板 Svelte 组件、控制器子域、Protyle DOM 与光标追踪
    setting/                       设置弹窗及 Switch / Select / Number 表单控件
  types/                           全局环境类型声明
  utils/                           思源内核 API 封装、HTML/JSON/字符串/缓存/日志/Tooltip 等纯工具
tests/                             基于 node:test 的回归单元测试套件
docs/                              功能说明、设计与规范文档
scripts/                           本地开发软链、安装与打包校验脚本
```

---

## 核心目录与模块职责

### 1. 插件入口与配置缓存 (`src/index.ts`, `src/config/`)

- `src/index.ts`: 注册自定义图标，依次初始化 `SettingService` → `DockService` → `TabService` → `TopBarService` → `DocumentService`；绑定全局 `ws-main`（同步失效文档缓存）、`switch-protyle`、`selectionchange`（主编辑区/卡片光标追踪），并在卸载时销毁全部服务与监听。
- `src/config/EnvConfig.ts`: 插件实例、App 对象、i18n 词典、移动端检测与最近文档 ID 单例。
- `src/config/CacheManager.ts`: 统一管理反链基础数据缓存、`getBacklinkDoc` 缓存、文档块序缓存、源窗口块缓存、最后筛选条件缓存及防抖失效定时器。

### 2. 反链面板 UI 与控制器 (`src/components/panel/`, `src/components/dock/`)

- **核心 Svelte 组件**：
  - `backlink-filter-panel-page.svelte`: 反链面板薄壳，连接响应式桥接状态与控制器生命周期，挂载提示条与确认弹窗。
  - `backlink-results-panel.svelte`: 顶栏搜索、排序下拉、全部展开/折叠及全局 4 档上下文控制栏。
  - `backlink-undo-snackbar.svelte`: 素材吸收后展示 10 秒倒计时反馈条与一键撤销入口。
  - `backlink-cascade-confirm-dialog.svelte`: 移动包含子块的标题时弹出级联迁移警告（支持“连同子块迁移”与“仅抽取标题文字”）。
  - `backlink-landing-popover.svelte`: 主编辑区未检测到明确光标落点时引导选择插入位置（文档末尾 / 活动章节末尾 / 文档首部）。
  - `components/dock/backlink-filter-panel-dock.svelte` & `backlink-dock-coordinator.js`: Dock 栏容器，负责移动端适配与宿主尺寸响应。
- **控制器与协调子域 (`backlink-panel-controller*.js`)**：
  - `backlink-panel-controller.js`: 主控制器组装中心，汇总初始化、渲染、导航、批处理、删除、吸收及右键菜单。
  - `backlink-panel-controller-init.js` / `-data.js` / `-rendering.js` / `-composition.js` / `-runtime.js`: 代际令牌并发守卫（`async-generation.ts`）、分批渲染、懒加载与编辑状态同步。
  - `backlink-panel-controller-actions.js` / `-bulk.js` / `-navigation.js` / `-open-actions.js`: 关键词防抖、全局上下文档位切换、文档内反链上下条轮播、面包屑跳转及多栏页签打开目标解析。
  - `backlink-panel-controller-ingest.js` & `backlink-cursor-tracker.js`: 划词切片 vs 整块移动双模式调度、跨笔记本安全门控、Undo 快照记录及 AST 容器边界逃逸（表格/代码块/公式块）。
- **DOM 与渲染辅助**：
  - `backlink-document-row.js` & `backlink-breadcrumb.js`: 文档标题行、控制条、目标块引用卡片与面包屑 HTML 渲染。
  - `backlink-protyle-dom.js`、`backlink-protyle-visibility.js`、`backlink-protyle-rendering.js`: 多宿主隔离的 `IntersectionObserver` 懒加载、`Protyle` 编辑器实例化与滚动后按源窗口裁剪可见块。
  - `backlink-document-open-target.js`、`backlink-opened-document.js`、`backlink-document-interaction.js`、`backlink-document-deletion.js`、`backlink-document-view-state.js`、`backlink-document-navigation.js`、`backlink-document-editor-targets.js`、`backlink-panel-header.js`、`backlink-panel-focus-refresh.js`、`backlink-panel-formatting.js`、`backlink-panel-query-params.js`、`backlink-panel-refresh.js`: 打开窗格解析、已有页签聚焦复用、删除源文档与高亮格式化等纯辅助。

### 3. 核心反链数据管线与素材服务 (`src/service/backlink/`)

- `backlink-data.ts`: 公共调度入口（`getBacklinkPanelData`、`getBacklinkPanelRenderData`）。
- `backlink-sql.ts`、`backlink-query-loaders.js`、`backlink-query-loader-siblings.js`: SQL 查询反链块与兄弟块，并通过思源批量接口 `getBlockKramdowns` + 精确文档块序 `getDocBlocksOrders` 组装上下文依赖。
- `backlink-panel-data-collectors.js`（及 `-core.js`、`-context.js`、`-helpers.js`）、`backlink-panel-base-data-builder.js`、`backlink-panel-data-assembly.js`: 收集并组装基础节点与关联定义块。
- `backlink-source-window.js`（及 `-planner.js`、`-structure.js`、`-loader.js`、`-ordering.js`）: 计算 Core / Nearby / Extended / Full 四级真实文档连续上下文窗口。
- `backlink-context.js`（及 `-rules.js`、`-meta.js`、`-budget.js`、`-match.js`）: 构建结构化上下文切片包、执行字符与节点数预算裁剪及高亮/命中提示。
- `backlink-filtering.js`、`backlink-render-data.js`、`backlink-render-data-dom.js`、`backlink-data-pipeline.js`、`backlink-data-fetch-stage.js`、`backlink-markdown.js`、`backlink-content-sanitize.js`、`backlink-target-resolver.js`、`backlink-document-pagination.js`: 多词搜索语法过滤、排序、数据组装与内容净化。
- `backlink-ingest-service.ts` & `time-capsule-undo-manager.ts`: Kramdown 边界对齐切片计算、只读/加密笔记本迁移守卫、块移动/切片原子事务执行，以及基于 `sessionStorage` 和 `updated` 脏数据检测的时光胶囊撤销栈。

### 4. 宿主服务与设置 (`src/service/plugin/`, `src/service/setting/`, `src/components/setting/`)

- `DocumentService.ts`、`document-title-icon-menus.js`、`document-backlink-host-lifecycle.js`、`document-bottom-display.js`、`document-protyle-guard.js`: 基于 `ResizeObserver` 与 `MutationObserver` 的事件驱动排版同步，管理文档底部及闪卡底部反链面板与文档标题右键菜单。
- `DockServices.ts`、`TabService.ts`、`TopBarService.ts`、`backlink-panel-host.js`: 管理右下角 Dock 入口（`⌥⇧B`）、独立反链页签（`⌥⇧T`）及受 `topBarDisplay` 开关动态控制的顶栏图标。
- `SettingService.ts`、`setting-config-resolver.js`、`BacklinkPanelFilterCriteriaService.ts`、`criteria-serialize.ts`: 插件设置读取/持久化、旧配置键自动迁移与文档块属性持久化。
- `components/setting/setting-page.svelte`（及 `setting-item.svelte`、`setting-util.ts`、`inputs/setting-{switch,select,input}.svelte`）: 基于多语言的插件设置界面。

---

## 测试与自动化门禁

所有核心模块均配有 `tests/*.test.js` 回归测试（基于 Node.js 原生 `node:test` 直跑 `.ts` 源码）：

```bash
pnpm test             # 运行全部回归测试
pnpm run typecheck    # 全仓 TypeScript + checkJs 类型检查
pnpm run build        # 生产构建并校验 package.zip 产物
```

GitHub Release 工作流（`.github/workflows/release.yml`）在打 Tag 发布前强制执行 `pnpm run typecheck`、`pnpm test`、`pnpm run build` 与 `pnpm run verify:package`。
