# Tooltip 悬浮提示重复问题分析与规避规范

## 1. 问题背景与现象

在思源笔记反向链接管理插件中，为了提升侧栏及窄屏容器中的阅读体验，我们为可能因截断（Ellipsis）无法完整展示的来源文档标题增加了鼠标悬浮查看全名的能力。

在最初实现中，开发人员出于兼顾宿主环境与原生浏览器的习惯，在标题 DOM 节点上同时设置了思源笔记的 `ariaLabel` 样式类与 HTML 原生 `title` 属性：

```html
<!-- 导致重复 Tooltip 的初始代码片段 -->
<span class="b3-list-item__text ariaLabel" 
      data-position="parentE" 
      data-tooltip-encoding="none" 
      aria-label="文档完整全名" 
      title="文档完整全名">
    文档完整全名
</span>
```

**问题现象**：
当用户在思源笔记桌面端（Electron 环境）将鼠标悬浮在侧栏来源文档标题上约 0.5 秒后，界面上先弹出了思源笔记原生黑底圆角的自定义气泡，随后又弹出了系统/Chromium 原生的黄色/白色矩形提示框。两层气泡重叠错位显示，导致严重的视觉干扰与界面残影。

---

## 2. 底层机理与冲突根源

### 2.1 浏览器 / Chromium 原生机制

`title` 是 HTML 标准属性。在 Chromium（包括 Electron、Chrome、Edge）内核中，当指针悬停在含有 `title` 属性的 DOM 元素上达到操作系统阈值（通常为 500ms ~ 1000ms）后，浏览器渲染引擎与操作系统 Shell 会协同在鼠标指针右下方直接弹出由系统窗口管理器托管的纯文本提示层。该提示层脱离 Web 页面 DOM 树，无法通过常规 CSS 选择器直接拦截或样式化。

### 2.2 思源笔记应用层 Tooltip 体系

思源笔记内部封装了一套统一、美观且支持键盘导航与富文本排版的 Tooltip 系统。核对 `siyuan-note` 源码（`app/src/dialog/tooltip.ts`）：

```typescript
// siyuan-note: app/src/dialog/tooltip.ts
export const initTooltips = () => {
    initHoverInput();
    document.addEventListener("mouseover", (event: MouseEvent) => {
        if (isTouchHoverInput()) {
            return;
        }
        const target = (event.target as Element).closest(".ariaLabel");
        if (target && !target.classList.contains("b3-tooltips")) {
            let message = target.getAttribute("aria-label") || "";
            if (target.getAttribute("data-tooltip-encoding") !== "none") {
                try {
                    message = decodeURIComponent(message);
                } catch (error) {}
            }
            if (message) {
                showTooltip(message, target, undefined, event);
                return;
            }
        }
        // ... 关闭提示逻辑
    });
};
```

思源的工作流为：
1. 全局在 `document` 上监听 `mouseover` 事件；
2. 命中带有 `.ariaLabel` 且不包含纯 CSS `.b3-tooltips` 的元素；
3. 读取 `aria-label` 属性文本；
4. 调用 `showTooltip`，动态计算屏幕可视区域与父容器坐标，将文本填入全局专用的 `#tooltip` DOM 容器中。

### 2.3 冲突本质

当同一元素上**同时挂载了 `class="ariaLabel"` 与 `title="..."`** 时：
- 思源的 `document.addEventListener("mouseover")` 捕获到目标，展示了基于 Web DOM 的应用层 `#tooltip` 气泡；
- Chromium 内核未感知业务层的 Tooltip，仍在倒计时结束后正常触发系统级原生 Tooltip；
- **两者同时生效，最终造成双重悬浮气泡叠加**。

---

## 3. 思源笔记官方规范与最佳实践

检索 `siyuan-note` 官方源码中核心组件（文档树 `docTree/row.ts`、最近文档 `openRecentDocs.ts`、路径解析 `pathName.ts`）：

```html
<!-- 官方文档树标准标题行 -->
<span class="b3-list-item__text ariaLabel" 
      data-delay="200" 
      data-position="parentE" 
      data-tooltip-encoding="none" 
      aria-label="文档标题">
    文档标题
</span>
```

官方在所有使用 `ariaLabel` 的 DOM 节点上**完全排除了 `title` 属性**。除属性分离外，官方还提供了以下配套属性组合：

| 属性 / 标记 | 作用说明 | 推荐取值 |
| :--- | :--- | :--- |
| `class="... ariaLabel"` | 声明由思源全局 Tooltip 管理器接管悬停事件 | 必填 |
| `aria-label="..."` | 存放 Tooltip 的文本内容（需做 HTML 属性转义） | 必填 |
| `data-position="..."` | 指定 Tooltip 气泡弹出的相对方位与锚点规则 | 侧栏/列表项推荐 `parentE`（父容器右侧，主编辑区方向） |
| `data-tooltip-encoding="..."` | 指定是否需要进行 `decodeURIComponent` 解码 | 设为 `none`，避免特殊文档名解码异常 |
| `data-delay="..."` | 指定指针悬浮防抖延迟（毫秒） | 推荐 `200`，避免鼠标掠过列表时快速闪烁 |
| `title` | 原生 Tooltip 属性 | **严禁与 ariaLabel 共存** |

---

## 4. 本项目修复方案

在反向链接来源文档行渲染逻辑（`src/components/panel/backlink-document-row.js`）中进行如下重构：

### 4.1 属性安全转义与声明式渲染

```javascript
// 属性值安全转义，防止文档标题中包含的双引号或特殊符号截断属性
function escapeHtmlAttr(value = "") {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildBacklinkDocumentListItemHtml({
  documentName = "",
  // ... 其他参数
} = {}) {
  const trimmedDocName = String(documentName || "").trim();
  // 仅在文档全名存在时挂载思源 Tooltip 体系属性，坚决不输出 title 属性
  const docTitleAttrs = trimmedDocName
    ? ` class="b3-list-item__text ariaLabel" data-position="parentE" data-tooltip-encoding="none" data-delay="200" aria-label="${escapeHtmlAttr(trimmedDocName)}"`
    : ` class="b3-list-item__text"`;

  return `
    <div class="backlink-document-header-row">
      <div class="backlink-document-title-row">
        <!-- 图标及展开箭头 -->
        <span${docTitleAttrs}>
          ${documentName}
        </span>
        <!-- 操作按钮与翻页计数 -->
      </div>
    </div>
  `;
}
```

### 4.2 动态更新与清理

当用户通过上一条/下一条按钮切换同一文档内的反链引用时，调用 `updateBacklinkDocumentLiNavigation` 动态更新 DOM，必须显式清理可能存在的遗留 `title` 属性：

```javascript
if (textElement) {
  const docName = String(
    documentGroup.documentName || textElement.textContent || "",
  ).trim();
  if (docName) {
    textElement.setAttribute?.("aria-label", docName);
    textElement.setAttribute?.("data-position", "parentE");
    textElement.setAttribute?.("data-tooltip-encoding", "none");
    textElement.setAttribute?.("data-delay", "200");
    textElement.classList?.add?.("ariaLabel");
    // 关键：若先前存在任何 title 属性，彻底移除避免原生 Tooltip 触发
    textElement.removeAttribute?.("title");
  } else {
    textElement.removeAttribute?.("aria-label");
    textElement.removeAttribute?.("title");
    textElement.removeAttribute?.("data-position");
    textElement.removeAttribute?.("data-tooltip-encoding");
    textElement.removeAttribute?.("data-delay");
    textElement.classList?.remove?.("ariaLabel");
  }
}
```

### 4.3 自动化测试防退化保障

在 `tests/backlink-document-row.test.js` 中建立自动化断言保护：

```javascript
// 验证渲染包含了思源标准属性
assert.match(html, /class="b3-list-item__text ariaLabel"/);
assert.match(html, /data-position="parentE"/);
assert.match(html, /data-tooltip-encoding="none"/);
assert.match(html, /data-delay="200"/);
assert.match(html, /aria-label="Document A"/);

// 防退化断言：严格禁止出现 title 属性
assert.doesNotMatch(html, /b3-list-item__text[^>]*title=/);
```

---

## 5. 插件开发 Tooltip 规避清单

为避免在后续模块（如面包屑、快捷操作栏、设置表单）中再次出现重复 Tooltip 问题，请遵循以下开发守则：

1. **二选一原则**：
   - 使用思源应用层气泡：必须使用 `class="... ariaLabel"` 配合 `aria-label="..."`，**绝对不可添加 `title` 属性**。
   - 使用轻量纯 CSS 气泡：使用 `class="... b3-tooltips b3-tooltips__s"` 配合 `aria-label="..."`，**不得混入 `ariaLabel` 和 `title`**。
   - 纯原生兜底：仅用于与思源框架完全解耦的独立原生容器（如独立打印预览页）。
2. **列表与侧栏必配 `parentE`**：
   - 处于侧边栏 Dock 内部的条目，务必配置 `data-position="parentE"`，使气泡朝向主编辑区开阔侧弹出，严禁向下弹出遮挡操作栏或下一条内容。
3. **高频交互增加 `data-delay="200"`**：
   - 列表项、按钮组等鼠标频繁掠过的区域应设置防抖延迟，保持与思源核心体验一致。
4. **属性转义不可省**：
   - 用户自定义的文档名、标签名、块内容在插入 `aria-label="..."` 时必须经过 HTML 特殊字符转义，防止引号导致 HTML 语法截断或 XSS 注入风险。
