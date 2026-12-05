<script lang="ts">
    import { createEventDispatcher } from "svelte";
    import { EnvConfig } from "@/config/EnvConfig";

    export let visible: boolean = false;
    export let headingTitle: string = "";
    export let childrenCount: number = 0;

    $: i18n = EnvConfig.ins.i18n || {};
    $: warningDescText = (
        i18n.cascadeWarningDesc ||
        "目标标题「${x}」下辖包含 ${y} 个子块"
    )
        .replace("${x}", headingTitle || i18n.untitledHeading || "未命名标题")
        .replace("${y}", String(childrenCount));
    $: warningSubDescText = (
        i18n.cascadeWarningSubDesc ||
        "整块物理搬移将连同这 ${x} 个子块整体迁移至当前正文，全库反链与引用关系将由思源内核自动重定向。"
    ).replace("${x}", String(childrenCount));

    const dispatch = createEventDispatcher<{
        confirmCascade: void;
        extractTitleOnly: void;
        cancel: void;
    }>();

    function handleKeydown(e: KeyboardEvent) {
        if (!visible) return;
        if (e.key === "Escape") {
            handleCancel();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            handleConfirm();
        }
    }

    function handleConfirm() {
        visible = false;
        dispatch("confirmCascade");
    }

    function handleExtractTitleOnly() {
        visible = false;
        dispatch("extractTitleOnly");
    }

    function handleCancel() {
        visible = false;
        dispatch("cancel");
    }
</script>

<svelte:window on:keydown={handleKeydown} />

{#if visible}
    <div class="b3-dialog__container">
        <!-- svelte-ignore a11y-click-events-have-key-events -->
        <div class="b3-dialog__scrim" on:click={handleCancel}></div>
        <div class="b3-dialog__box" role="dialog" aria-modal="true">
            <div class="b3-dialog__header">
                <span class="ft__warning">⚠️</span>
                <span class="b3-dialog__title">{i18n.cascadeWarningTitle || "标题级联结构迁移警示"}</span>
            </div>
            <div class="b3-dialog__content">
                <p class="cascade-warning-desc">
                    {warningDescText}
                </p>
                <p class="cascade-warning-sub">
                    {warningSubDescText}
                </p>
            </div>
            <div class="b3-dialog__action">
                <button class="b3-button b3-button--cancel" on:click={handleCancel}>
                    {i18n.cancelAction || "取消"} (Esc)
                </button>
                <button class="b3-button b3-button--text" on:click={handleExtractTitleOnly}>
                    {i18n.extractTitleOnly || "仅抽取标题文字"}
                </button>
                <button class="b3-button b3-button--warning" on:click={handleConfirm}>
                    {i18n.confirmCascadeMove || "整块连同子块迁移"} (Ctrl+Enter)
                </button>
            </div>
        </div>
    </div>
{/if}

<style lang="scss">
    .b3-dialog__container {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        z-index: 1002;
        display: flex;
        align-items: center;
        justify-content: center;

        .b3-dialog__scrim {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: rgba(0, 0, 0, 0.45);
        }

        .b3-dialog__box {
            position: relative;
            z-index: 1;
            min-width: 420px;
            max-width: 540px;
            background-color: var(--b3-theme-surface, #ffffff);
            border-radius: 8px;
            box-shadow: 0 8px 32px rgba(0, 0, 0, 0.24);
            overflow: hidden;
            border: 1px solid var(--b3-theme-surface-lighter, #e0e0e0);

            .b3-dialog__header {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 16px 20px 12px;
                font-size: 15px;
                font-weight: 600;
                border-bottom: 1px solid var(--b3-theme-surface-lighter, #f0f0f0);
            }

            .b3-dialog__content {
                padding: 16px 20px;
                font-size: 13px;
                line-height: 1.6;
                color: var(--b3-theme-on-surface, #333333);

                .cascade-warning-desc {
                    margin-bottom: 8px;
                }

                .cascade-warning-sub {
                    color: var(--b3-theme-on-surface-light, #777777);
                    font-size: 12px;
                }
            }

            .b3-dialog__action {
                display: flex;
                align-items: center;
                justify-content: flex-end;
                gap: 10px;
                padding: 12px 20px 16px;
                background-color: var(--b3-theme-surface-light, #fafafa);
                border-top: 1px solid var(--b3-theme-surface-lighter, #f0f0f0);
            }
        }
    }
</style>
