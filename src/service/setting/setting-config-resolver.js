const BACKLINK_CONTEXT_PRESET_DEFAULTS = {
  compact: {
    backlinkContextMaxVisibleFragments: 4,
    backlinkContextMaxVisibleChars: 160,
    backlinkContextMaxDepth: 2,
    backlinkContextMaxExpandedNodes: 8,
  },
  balanced: {
    backlinkContextMaxVisibleFragments: 6,
    backlinkContextMaxVisibleChars: 240,
    backlinkContextMaxDepth: 3,
    backlinkContextMaxExpandedNodes: 12,
  },
  expanded: {
    backlinkContextMaxVisibleFragments: 8,
    backlinkContextMaxVisibleChars: 360,
    backlinkContextMaxDepth: 4,
    backlinkContextMaxExpandedNodes: 18,
  },
};

export function getBacklinkContextPresetDefaults(preset = "balanced") {
  const defaults =
    BACKLINK_CONTEXT_PRESET_DEFAULTS[preset] ||
    BACKLINK_CONTEXT_PRESET_DEFAULTS.balanced;
  return { ...defaults };
}

const DEFAULT_SETTING_CONFIG = {
  dockDisplay: true,
  documentBottomDisplay: false,
  flashCardBottomDisplay: false,
  topBarDisplay: true,
  cacheAfterResponseMs: -1,
  cacheExpirationTime: 5 * 60,
  useParentIdIdx: false,
  documentBottomBacklinkPaddingWidth: null,
  docBottomBacklinkPanelViewExpand: true,
  pageSize: 8,
  backlinkBlockSortMethod: "modifiedDesc",
  showBacklinkProtyleBreadcrumb: false,
  enableLogPrint: false,
  showReferencedTargetBlock: false,
  defaultExpandedListItemLevel: 0,
  backlinkContextPreset: "balanced",
  backlinkContextMaxVisibleFragments: 6,
  backlinkContextMaxVisibleChars: 240,
  backlinkContextMaxDepth: 3,
  backlinkContextMaxExpandedNodes: 12,
};

export function createDefaultSettingConfig() {
  return { ...DEFAULT_SETTING_CONFIG };
}

function stripUndefinedProperties(obj) {
  if (!obj || typeof obj !== "object") {
    return {};
  }
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function resolveSettingConfig(persistentConfig = {}) {
  const normalizedPersistentConfig = stripUndefinedProperties(persistentConfig);
  const resolvedPreset = resolveBacklinkContextPreset(normalizedPersistentConfig);
  let showBacklinkProtyleBreadcrumb =
    normalizedPersistentConfig.showBacklinkProtyleBreadcrumb;
  if (
    showBacklinkProtyleBreadcrumb === undefined &&
    normalizedPersistentConfig.hideBacklinkProtyleBreadcrumb !== undefined
  ) {
    showBacklinkProtyleBreadcrumb =
      !normalizedPersistentConfig.hideBacklinkProtyleBreadcrumb;
  }
  // 旧版配置 key 为拼写错误的 usePraentIdIdx，迁移到 useParentIdIdx
  let useParentIdIdx = normalizedPersistentConfig.useParentIdIdx;
  if (
    useParentIdIdx === undefined &&
    normalizedPersistentConfig.usePraentIdIdx !== undefined
  ) {
    useParentIdIdx = normalizedPersistentConfig.usePraentIdIdx;
  }
  return {
    ...createDefaultSettingConfig(),
    ...BACKLINK_CONTEXT_PRESET_DEFAULTS[resolvedPreset],
    ...normalizedPersistentConfig,
    ...(showBacklinkProtyleBreadcrumb !== undefined
      ? { showBacklinkProtyleBreadcrumb }
      : {}),
    ...(useParentIdIdx !== undefined ? { useParentIdIdx } : {}),
    backlinkContextPreset: resolvedPreset,
  };
}

export function shouldPersistSettingConfig(currentConfig = {}, nextConfig = {}) {
  return JSON.stringify(currentConfig) !== JSON.stringify(nextConfig);
}

function resolveBacklinkContextPreset(persistentConfig = {}) {
  if (persistentConfig.backlinkContextPreset) {
    return persistentConfig.backlinkContextPreset;
  }

  if (persistentConfig.queryChildDefBlockForHeadline === true) {
    return "expanded";
  }

  if (
    persistentConfig.queryParentDefBlock === false &&
    persistentConfig.querrChildDefBlockForListItem === false &&
    persistentConfig.queryChildDefBlockForHeadline === false
  ) {
    return "compact";
  }

  return "balanced";
}
