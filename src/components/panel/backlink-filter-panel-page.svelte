<script lang="ts">
    import type { Custom } from "siyuan";
    import { onDestroy, onMount } from "svelte";
    import { SettingService } from "@/service/setting/SettingService";
    import {
        createBacklinkDocumentViewState,
    } from "./backlink-document-view-state.js";
    import { createBacklinkPanelController } from "./backlink-panel-controller.js";
    import BacklinkResultsPanel from "./backlink-results-panel.svelte";
    import BacklinkUndoSnackbar from "./backlink-undo-snackbar.svelte";
    import BacklinkCascadeConfirmDialog from "./backlink-cascade-confirm-dialog.svelte";
    import BacklinkLandingPopover from "./backlink-landing-popover.svelte";
    import { timeCapsuleUndoManager } from "@/service/backlink/time-capsule-undo-manager";
    import { EnvConfig } from "@/config/EnvConfig";
    import { showMessage } from "siyuan";
    import "./backlink-filter-panel-page.css";

    export let rootId: string;
    export let focusBlockId: string = "";
    export let currentTab: Custom;
    export let panelBacklinkViewExpand = true;

    let backlinkPanelAreaElement: HTMLDivElement;
    let previousRootId: string;
    let backlinkULElement: HTMLElement;
    let backlinkFilterPanelBaseData;
    let backlinkFilterPanelRenderData;
    let queryParams;
    let defalutEditors = [];
    let inputChangeTimeoutId: NodeJS.Timeout;
    const backlinkDocumentViewState = createBacklinkDocumentViewState();
    let backlinkProtyleItemFoldMap = new Map<string, Set<string>>();
    let backlinkProtyleHeadingExpandMap = new Map<string, boolean>();
    let backlinkDocumentEditorMap = new Map();
    let backlinkDocumentGroupArray = [];
    let displayHintPanelBaseDataCacheUsage = false;
    let displayHintBacklinkBlockCacheUsage = false;
    let showBacklinkProtyleBreadcrumb =
        SettingService.ins.SettingConfig?.showBacklinkProtyleBreadcrumb ?? false;
    let showReferencedTargetBlock =
        SettingService.ins.SettingConfig?.showReferencedTargetBlock ?? false;
    let backlinkGlobalContextVisibilityLevel =
        backlinkDocumentViewState.globalContextVisibilityLevel;
    let unsubscribeSetting: (() => void) | null = null;

    let snackbarVisible: boolean = false;
    let snackbarMessage: string = "";
    let snackbarTriggerCount: number = 0;
    let cascadeDialogVisible: boolean = false;
    let cascadeHeadingTitle: string = "";
    let cascadeChildrenCount: number = 0;
    let cascadeDialogCallbacks: { onConfirmCascade?: () => void; onExtractTitleOnly?: () => void } = {};
    let landingPopoverVisible: boolean = false;
    let landingPopoverTargetTitle: string = "";
    let landingPopoverResolver: ((position: "docEnd" | "docStart" | "activeSectionEnd" | null) => void) | null = null;

    // 响应式桥接说明：下方 state 对象的 setter 会被 Svelte 编译为 $$invalidate，
    // 但仅当对应变量被模板或响应式语句引用时才真正触发 UI 更新（如 rootId / queryParams）；
    // defalutEditors / inputChangeTimeoutId / backlinkProtyleItemFoldMap 等纯 JS 侧字段
    // 的 setter 不会产生 invalidation，属预期行为。控制器必须通过 setter 写入桥接字段，
    // 直接改组件变量（绕过 state）不会驱动任何渲染。
    const state = {
        get rootId() {
            return rootId;
        },
        set rootId(value) {
            rootId = value;
        },
        get focusBlockId() {
            return focusBlockId;
        },
        set focusBlockId(value) {
            focusBlockId = value;
        },
        get currentTab() {
            return currentTab;
        },
        get previousRootId() {
            return previousRootId;
        },
        set previousRootId(value) {
            previousRootId = value;
        },
        get backlinkULElement() {
            return backlinkULElement;
        },
        set backlinkULElement(value) {
            backlinkULElement = value;
        },
        get backlinkFilterPanelBaseData() {
            return backlinkFilterPanelBaseData;
        },
        set backlinkFilterPanelBaseData(value) {
            backlinkFilterPanelBaseData = value;
        },
        get backlinkFilterPanelRenderData() {
            return backlinkFilterPanelRenderData;
        },
        set backlinkFilterPanelRenderData(value) {
            backlinkFilterPanelRenderData = value;
        },
        get queryParams() {
            return queryParams;
        },
        set queryParams(value) {
            queryParams = value;
        },
        get defalutEditors() {
            return defalutEditors;
        },
        set defalutEditors(value) {
            defalutEditors = value;
        },
        get inputChangeTimeoutId() {
            return inputChangeTimeoutId;
        },
        set inputChangeTimeoutId(value) {
            inputChangeTimeoutId = value;
        },
        get backlinkDocumentViewState() {
            return backlinkDocumentViewState;
        },
        get backlinkGlobalContextVisibilityLevel() {
            return backlinkGlobalContextVisibilityLevel;
        },
        set backlinkGlobalContextVisibilityLevel(value) {
            backlinkGlobalContextVisibilityLevel = value;
            backlinkDocumentViewState.globalContextVisibilityLevel = value;
        },
        get backlinkDocumentFoldMap() {
            return backlinkDocumentViewState.documentFoldMap;
        },
        get backlinkDocumentActiveIndexMap() {
            return backlinkDocumentViewState.documentActiveIndexMap;
        },
        get backlinkProtyleItemFoldMap() {
            return backlinkProtyleItemFoldMap;
        },
        set backlinkProtyleItemFoldMap(value) {
            backlinkProtyleItemFoldMap = value;
        },
        get backlinkProtyleHeadingExpandMap() {
            return backlinkProtyleHeadingExpandMap;
        },
        set backlinkProtyleHeadingExpandMap(value) {
            backlinkProtyleHeadingExpandMap = value;
        },
        get backlinkDocumentEditorMap() {
            return backlinkDocumentEditorMap;
        },
        set backlinkDocumentEditorMap(value) {
            backlinkDocumentEditorMap = value;
        },
        get backlinkDocumentGroupArray() {
            return backlinkDocumentGroupArray;
        },
        set backlinkDocumentGroupArray(value) {
            backlinkDocumentGroupArray = value;
        },
        get panelBacklinkViewExpand() {
            return panelBacklinkViewExpand;
        },
        set panelBacklinkViewExpand(value) {
            panelBacklinkViewExpand = value;
        },
        get displayHintPanelBaseDataCacheUsage() {
            return displayHintPanelBaseDataCacheUsage;
        },
        set displayHintPanelBaseDataCacheUsage(value) {
            displayHintPanelBaseDataCacheUsage = value;
        },
        get displayHintBacklinkBlockCacheUsage() {
            return displayHintBacklinkBlockCacheUsage;
        },
        set displayHintBacklinkBlockCacheUsage(value) {
            displayHintBacklinkBlockCacheUsage = value;
        },
        get showBacklinkProtyleBreadcrumb() {
            return showBacklinkProtyleBreadcrumb;
        },
        set showBacklinkProtyleBreadcrumb(value) {
            showBacklinkProtyleBreadcrumb = value;
        },
        get showReferencedTargetBlock() {
            return showReferencedTargetBlock;
        },
        set showReferencedTargetBlock(value) {
            showReferencedTargetBlock = value;
        },
        onShowSnackbar(message: string) {
            snackbarMessage = message;
            snackbarTriggerCount += 1;
            snackbarVisible = true;
        },
        onShowCascadeDialog(payload: any) {
            cascadeHeadingTitle = payload.headingTitle || "";
            cascadeChildrenCount = payload.childrenCount || 0;
            cascadeDialogCallbacks = {
                onConfirmCascade: payload.onConfirmCascade,
                onExtractTitleOnly: payload.onExtractTitleOnly,
            };
            cascadeDialogVisible = true;
        },
        onSelectLandingPosition(payload: { targetDocTitle?: string }) {
            if (landingPopoverResolver) {
                landingPopoverResolver(null);
                landingPopoverResolver = null;
            }
            landingPopoverTargetTitle = payload?.targetDocTitle || "";
            landingPopoverVisible = true;
            return new Promise<"docEnd" | "docStart" | "activeSectionEnd" | null>((resolve) => {
                landingPopoverResolver = resolve;
            });
        },
    };

    const controller = createBacklinkPanelController(state);

    $: if (rootId !== previousRootId) {
        controller.initBaseData();
    }
    // 面板展开状态持久化：仅依赖 panelBacklinkViewExpand（变化时才重跑，避免 rootId 切换时
    // 把旧文档条件写到新文档名下）；queryParams 的持久化由 updateRenderData 成功路径显式触发。
    $: if (panelBacklinkViewExpand !== undefined) {
        controller.updateLastCriteria();
    }

    onMount(() => {
        showBacklinkProtyleBreadcrumb =
            SettingService.ins.SettingConfig?.showBacklinkProtyleBreadcrumb ?? false;
        showReferencedTargetBlock =
            SettingService.ins.SettingConfig?.showReferencedTargetBlock ?? false;
        unsubscribeSetting = SettingService.ins.addListener((config) => {
            showBacklinkProtyleBreadcrumb =
                config.showBacklinkProtyleBreadcrumb ?? false;
            state.showBacklinkProtyleBreadcrumb = showBacklinkProtyleBreadcrumb;

            showReferencedTargetBlock =
                config.showReferencedTargetBlock ?? false;
            state.showReferencedTargetBlock = showReferencedTargetBlock;
            controller.syncAllBacklinkTargetSections?.(showReferencedTargetBlock);
        });

        if (rootId !== previousRootId) {
            controller.initBaseData();
        }
        controller.initEvent();
    });

    onDestroy(() => {
        if (landingPopoverResolver) {
            landingPopoverResolver(null);
            landingPopoverResolver = null;
        }
        unsubscribeSetting?.();
        controller.destroyEvent?.();
        controller.clearBacklinkProtyleList();
    });
</script>

<div class="backlink-panel__area" bind:this={backlinkPanelAreaElement}>
    {#if !rootId}
        <p style="padding: 10px 20px;">{EnvConfig.ins.i18n?.noCurrentDocInfo || "没有获取到当前文档信息，请切换文档重试"}</p>
    {/if}
    {#if displayHintPanelBaseDataCacheUsage}
        <p style="padding: 10px 20px;">{EnvConfig.ins.i18n?.cacheUsedHint || "此次面板使用了缓存数据"}</p>
    {/if}

    <BacklinkResultsPanel
        bind:panelBacklinkViewExpand
        bind:backlinkULElement
        {queryParams}
        {backlinkFilterPanelRenderData}
        {displayHintBacklinkBlockCacheUsage}
        {showBacklinkProtyleBreadcrumb}
        {showReferencedTargetBlock}
        {backlinkGlobalContextVisibilityLevel}
        resetBacklinkQueryParametersToDefault={controller.resetBacklinkQueryParametersToDefault}
        refreshBacklinkPanelToCurrentMainDocument={controller.refreshBacklinkPanelToCurrentMainDocument}
        updateRenderData={controller.updateRenderData}
        handleBacklinkKeywordInput={controller.handleBacklinkKeywordInput}
        setAllBacklinkDocumentContextVisibilityLevel={controller.setAllBacklinkDocumentContextVisibilityLevel}
        stepAllBacklinkDocumentContextVisibilityLevel={controller.stepAllBacklinkDocumentContextVisibilityLevel}
        expandAllBacklinkDocument={controller.expandAllBacklinkDocument}
        expandAllBacklinkListItemNode={controller.expandAllBacklinkListItemNode}
        collapseAllBacklinkDocument={controller.collapseAllBacklinkDocument}
        collapseAllBacklinkListItemNode={controller.collapseAllBacklinkListItemNode}
    />
</div>

<!-- 全局固定定位反馈条与确认弹窗放在隔离容器之外，避免被 .backlink-panel__area 的 isolation: isolate 截断层叠上下文 -->
<BacklinkUndoSnackbar
    bind:visible={snackbarVisible}
    message={snackbarMessage}
    triggerCount={snackbarTriggerCount}
    on:undo={async () => {
        const res = await timeCapsuleUndoManager.undoLatest();
        if (res.success) {
            showMessage(EnvConfig.ins.i18n?.undoIngestSuccessTip || "已撤销内容移动，原块已恢复");
            controller.refreshBacklinkPanelToCurrentMainDocument();
        } else if (res.isDirty) {
            showMessage(EnvConfig.ins.i18n?.undoIngestDirtyBlockedTip || "目标块已被二次编辑，为防止丢失内容已阻断自动撤销");
        } else {
            showMessage(res.errorMessage || EnvConfig.ins.i18n?.undoFailedTip || "撤销失败");
        }
    }}
/>

<BacklinkCascadeConfirmDialog
    bind:visible={cascadeDialogVisible}
    headingTitle={cascadeHeadingTitle}
    childrenCount={cascadeChildrenCount}
    on:confirmCascade={() => {
        cascadeDialogCallbacks.onConfirmCascade?.();
    }}
    on:extractTitleOnly={() => {
        cascadeDialogCallbacks.onExtractTitleOnly?.();
    }}
/>

<BacklinkLandingPopover
    bind:visible={landingPopoverVisible}
    targetDocTitle={landingPopoverTargetTitle}
    on:select={(event) => {
        const resolve = landingPopoverResolver;
        landingPopoverResolver = null;
        resolve?.(event.detail.position);
    }}
    on:cancel={() => {
        const resolve = landingPopoverResolver;
        landingPopoverResolver = null;
        resolve?.(null);
    }}
/>
