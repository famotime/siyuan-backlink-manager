# 侧栏 Dock 同分区替代与 CSS 隐藏机制案例分析

## 1. 案例背景与问题现象

在思源笔记中使用反链管家插件侧栏 Dock 时，用户反馈出现如下异常现象：

1. **多侧栏并存异常**：点击打开反链管家侧栏 Dock 时，无法替代当前已打开的其他插件侧栏（例如文档助手、原生反链等），而是会在界面上新增并列出一栏，造成两个侧栏面板同时展开。
2. **位置调整无效**：用户尝试在思源图标栏上右键将反链管家“移动到右下”，与其他右下插件置于同一分区后，点击反链管家依然会与右下的其他插件同时并存，未能恢复正常的同侧栏互斥替代行为。

---

## 2. 根因排查与推演过程

排查过程经历了从“侧栏分区配置”到“内核 Tab 隐藏契约与 CSS 权重”的深入推演：

### 2.1 阶段一：Dock 默认分区差异分析（表面因素）

思源笔记的侧边栏具有双分区架构：
- **Top 分区（`index 0`，如 `RightTop`）**：对应侧栏图标栏上半段；
- **Bottom 分区（`index 1`，如 `RightBottom`）**：对应侧栏图标栏下半段。

思源笔记内核的 `toggleModel` 逻辑规定：
- 若两个图标分属不同分区（一上一下），思源会同时展开两个窗口（Wnd 0 与 Wnd 1），视觉上表现为上下切分或双面板并存；
- 若两个图标位于同一分区，点击其中一个应当清除同分区的激活态，切换内部 Tab，实现互斥替代。

代码审查发现反链管家的 `DEFAULT_BACKLINK_DOCK_CONFIG.position` 曾被硬编码为 `RightTop`，而思源原生反链和很多插件默认位于 `RightBottom`。然而，当用户手动将反链管家右键“移动到右下”使其与目标插件处于同一分区后，**多侧栏并存的问题依旧存在**。这证实了分区差异并非导致“无法替代”的根本原因。

### 2.2 阶段二：思源 Tab 切换与隐藏契约

深入核对思源笔记源码（`app/src/layout/dock/index.ts`）中 Dock Tab 的切换逻辑：
```typescript
// tab 切换
Array.from(wnd.element.querySelector(".layout-tab-container").children).forEach(item => {
    if (item.getAttribute("data-id") === target.getAttribute("data-id")) {
        item.classList.remove("fn__none");
        setPanelFocus(item);
    } else {
        item.classList.add("fn__none");
    }
});
```
- 思源笔记在同一个窗口容器（`.layout-tab-container`）中容纳该分区下的所有 Tab 面板；
- 当激活某个 Tab 时，思源会将其他未激活 Tab 节点添加 `.fn__none` class；
- 思源全局底层样式中对 `.fn__none` 的定义为：
  ```css
  .fn__none {
      display: none !important;
  }
  ```

### 2.3 阶段三：CSS 特异性（Specificity）击穿隐藏机制（根本原因）

审查最近提交的吸顶与 Flex 布局改造（commit `00e981f`），在 `src/components/panel/backlink-filter-panel-page.css` 中引入了如下样式：
```css
.backlink-panel-dock-host,
.dockPanel.sy__siyuan-backlink-managerbacklink-panel-dock {
    height: 100% !important;
    min-height: 0 !important;
    display: flex !important; /* 👈 关键冲突源 */
    flex-direction: column !important;
    overflow: hidden !important;
}
```

分析 CSS 规范的特异性计算与 `!important` 级联仲裁规则：
1. 思源笔记全局隐藏类选择器：`.fn__none`，包含 1 个 class，特异性权重为 **`(0, 1, 0)`**；
2. 反链管家面板宿主选择器：`.dockPanel.sy__siyuan-backlink-managerbacklink-panel-dock`，包含 2 个 class，特异性权重为 **`(0, 2, 0)`**；
3. 根据 CSS 层叠规则，当两条规则均声明 `!important` 时，**由特异性更高的选择器胜出**：
   $$\text{Specificity } (0, 2, 0) > (0, 1, 0)$$
4. **致命影响**：即使思源笔记在切换 Tab 时为反链管家面板添加了 `.fn__none`，反链管家宿主的 `display: flex !important` 依然强行覆盖了思源的 `display: none !important`。
5. **最终表现**：反链管家面板无法被思源隐藏，始终保持 `display: flex` 渲染。在 `.layout-tab-container` 弹性布局容器中，新打开的插件面板与未被隐藏的反链管家面板同时并列展开，呈现为“新增一个侧栏且永远无法被替代”。

---

## 3. 解决方案与实施

### 3.1 CSS 层叠守卫修复

在 `src/components/panel/backlink-filter-panel-page.css` 中引入状态守卫与高优先级隐藏兜底：

1. **正常激活态增加 `:not(.fn__none)` 守卫**：
   确保仅在面板未被思源隐藏时才应用 `display: flex !important`，一旦带有 `.fn__none` 类，该规则立即失效；
2. **显式声明 `.fn__none` 态为 `display: none !important`**：
   以最高特异性（权重 `(0, 3, 0)`）确保隐藏指令绝不被任何其他同级样式破坏。

```css
/* ==========================================================================
   Dock 侧边栏布局：顶栏固定，列表独立滚动，文档卡片头部精准吸顶
   必须严格避开 .fn__none，防止高权重 !important 覆盖思源原生隐藏逻辑导致面板无法折叠/切换
   ========================================================================== */
.backlink-panel-dock-host:not(.fn__none),
.dockPanel.sy__siyuan-backlink-managerbacklink-panel-dock:not(.fn__none) {
    height: 100% !important;
    min-height: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
}

.backlink-panel-dock-host.fn__none,
.dockPanel.sy__siyuan-backlink-managerbacklink-panel-dock.fn__none {
    display: none !important;
}
```

### 3.2 默认停靠位置对齐

在 `src/service/plugin/DockServices.ts` 中，将 `DEFAULT_BACKLINK_DOCK_CONFIG.position` 恢复为规范的 `"RightBottom"`，与思源笔记官方原生反链保持一致，避免新用户初始安装时与右下常用面板产生跨分区多窗口切分。

### 3.3 自动化测试防护网

在 `tests/backlink-document-sticky.test.js` 和 `tests/backlink-dock-config.test.js` 中增加静态语法与语义断言：
- 严禁对 Dock 宿主无守卫声明 `display: flex !important`；
- 宿主容器必须包含 `.fn__none` 隐藏声明与 `:not(.fn__none)` 守卫；
- 默认停靠位置锁定为 `RightBottom`。

---

## 4. 插件开发经验与规约总结

1. **避免在宿主根节点滥用多类名 `!important` 声明 `display`**：
   思源笔记各类宿主（Dock Panel、Tab Panel、Protyle 嵌入容器等）统一依赖全局工具类 `.fn__none` 进行显隐控制。若插件对挂载根节点直接声明高特异性的 `display: ... !important`，将直接击穿宿主的显示调度。
2. **状态性属性必须配合伪类或独立子容器**：
   若组件内部确需特定的布局模式（如 Flex / Grid），建议尽可能将样式封装在插件自身的内部容器（如 `.backlink-panel-dock-container`）中，保持宿主挂载节点使用宿主原生分配的 `.fn__flex-column`；若必须修饰宿主，必须附加 `:not(.fn__none)` 排除隐藏态。
3. **正确理解 Dock 分区与 Tab 容器的生命周期**：
   - 分区（Top / Bottom）决定外层窗口切分（上下排布或联合展开）；
   - 窗口内的 Tab 切换依赖 DOM 显示状态，互斥替代的前提是旧 Tab 能被正常置为 `display: none`。
