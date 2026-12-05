export const BACKLINK_CONTEXT_SOURCE_RULES = {
  self: {
    label: "反链块",
    visibilityLevel: "core",
    defaultVisible: true,
    searchable: true,
    filterable: true,
    budgetPriority: 1,
    matchPriority: 1,
  },
  document: {
    label: "文档",
    visibilityLevel: "core",
    defaultVisible: false,
    searchable: false,
    filterable: false,
    budgetPriority: 2,
    matchPriority: 5,
  },
  parent: {
    label: "父级",
    visibilityLevel: "nearby",
    defaultVisible: false,
    searchable: true,
    filterable: true,
    budgetPriority: 3,
    matchPriority: 3,
  },
  child_headline: {
    label: "标题子级",
    visibilityLevel: "nearby",
    defaultVisible: false,
    searchable: true,
    filterable: true,
    budgetPriority: 4,
    matchPriority: 4,
  },
  child_list: {
    label: "列表子级",
    visibilityLevel: "nearby",
    defaultVisible: false,
    searchable: true,
    filterable: true,
    budgetPriority: 4,
    matchPriority: 4,
  },
  sibling_prev: {
    label: "前相邻块",
    visibilityLevel: "nearby",
    defaultVisible: false,
    searchable: true,
    filterable: true,
    budgetPriority: 3,
    matchPriority: 2,
  },
  sibling_next: {
    label: "后相邻块",
    visibilityLevel: "nearby",
    defaultVisible: false,
    searchable: true,
    filterable: true,
    budgetPriority: 3,
    matchPriority: 2,
  },
  expanded: {
    label: "扩展结构",
    visibilityLevel: "extended",
    defaultVisible: false,
    searchable: false,
    filterable: false,
    budgetPriority: 6,
    matchPriority: 99,
  },
};

// 可见级别顺序的唯一事实来源，组件层与服务层共用
export const BACKLINK_CONTEXT_VISIBILITY_LEVELS = [
  "core",
  "nearby",
  "extended",
  "full",
];

const BACKLINK_CONTEXT_VISIBILITY_LEVEL_ORDER = Object.fromEntries(
  BACKLINK_CONTEXT_VISIBILITY_LEVELS.map((level, index) => [level, index + 1]),
);

const DEFAULT_BACKLINK_CONTEXT_SOURCE_RULE = {
  label: "上下文",
  visibilityLevel: "extended",
  defaultVisible: false,
  searchable: false,
  filterable: false,
  budgetPriority: 99,
  matchPriority: 99,
};

const BACKLINK_CONTEXT_SOURCE_I18N_KEYS = {
  self: "contextSourceSelf",
  document: "contextSourceDocument",
  parent: "contextSourceParent",
  child_headline: "contextSourceChildHeadline",
  child_list: "contextSourceChildList",
  sibling_prev: "contextSourceSiblingPrev",
  sibling_next: "contextSourceSiblingNext",
  expanded: "contextSourceExpanded",
};

export function getBacklinkContextSourceRule(sourceType) {
  return (
    BACKLINK_CONTEXT_SOURCE_RULES[sourceType] ||
    DEFAULT_BACKLINK_CONTEXT_SOURCE_RULE
  );
}

/** 获取上下文来源的多语言展示标签（i18n 缺失时回退中文默认值） */
export function getBacklinkContextSourceLabel(sourceType, i18n = {}) {
  const rule = getBacklinkContextSourceRule(sourceType);
  const key = BACKLINK_CONTEXT_SOURCE_I18N_KEYS[sourceType] || "contextSourceDefault";
  return (key && i18n?.[key]) || rule.label;
}

export function getBacklinkContextVisibilityLevelOrder(level = "core") {
  return (
    BACKLINK_CONTEXT_VISIBILITY_LEVEL_ORDER[level] ||
    BACKLINK_CONTEXT_VISIBILITY_LEVEL_ORDER.core
  );
}
