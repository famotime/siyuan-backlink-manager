<script lang="ts">
    import { createEventDispatcher } from "svelte";
    import { EnvConfig } from "@/config/EnvConfig";

    export let visible: boolean = false;
    export let targetDocTitle: string = "";

    const dispatch = createEventDispatcher<{
        select: { position: "docEnd" | "docStart" | "activeSectionEnd" };
        cancel: void;
    }>();

    let selectedIndex: number = 0;
    $: i18n = EnvConfig.ins.i18n || {};
    $: options = [
        {
            id: "docEnd" as const,
            label: i18n.landingPosDocEnd || "插入至文档末尾",
            desc: i18n.landingPosDocEndDesc || "在目标文档的最底部追加一个新段落",
        },
        {
            id: "activeSectionEnd" as const,
            label: i18n.landingPosActiveSectionEnd || "插入至当前活动章节末尾",
            desc: i18n.landingPosActiveSectionEndDesc || "追加在最后活跃小节之后",
        },
        {
            id: "docStart" as const,
            label: i18n.landingPosDocStart || "插入至文档首部",
            desc: i18n.landingPosDocStartDesc || "紧随文档标题之后插入",
        },
    ];
    $: if (visible) {
        selectedIndex = 0;
    }

    function handleKeydown(e: KeyboardEvent) {
        if (!visible) return;
        if (e.key === "Escape") {
            handleCancel();
        } else if (e.key === "Enter") {
            handleConfirm();
        } else if (e.key === "ArrowDown") {
            selectedIndex = (selectedIndex + 1) % options.length;
            e.preventDefault();
        } else if (e.key === "ArrowUp") {
            selectedIndex = (selectedIndex - 1 + options.length) % options.length;
            e.preventDefault();
        }
    }

    function handleConfirm() {
        visible = false;
        dispatch("select", { position: options[selectedIndex].id });
    }

    function handleSelectOption(pos: "docEnd" | "docStart" | "activeSectionEnd") {
        visible = false;
        dispatch("select", { position: pos });
    }

    function handleCancel() {
        visible = false;
        dispatch("cancel");
    }
</script>

<svelte:window on:keydown={handleKeydown} />

{#if visible}
    <div class="landing-popover__container">
        <!-- svelte-ignore a11y-click-events-have-key-events -->
        <div class="landing-popover__mask" on:click={handleCancel}></div>
        <div class="landing-popover__menu" role="menu">
            <div class="landing-popover__header">
                <span class="landing-popover__title">{i18n.landingPopoverTitle || "选择插入落点"}</span>
                {#if targetDocTitle}
                    <span class="landing-popover__target">（{targetDocTitle}）</span>
                {/if}
            </div>
            <div class="landing-popover__list">
                {#each options as opt, idx}
                    <div
                        class="landing-popover__item {idx === selectedIndex ? 'landing-popover__item--active' : ''}"
                        role="menuitem"
                        tabindex="0"
                        on:click={() => handleSelectOption(opt.id)}
                        on:mouseenter={() => (selectedIndex = idx)}
                        on:keydown={(e) => e.key === "Enter" && handleSelectOption(opt.id)}
                    >
                        <div class="landing-popover__item-title">{opt.label}</div>
                        <div class="landing-popover__item-desc">{opt.desc}</div>
                    </div>
                {/each}
            </div>
            <div class="landing-popover__footer">
                <span>{i18n.landingPopoverFooter || "↑↓ 切换 · Enter 确认 · Esc 取消"}</span>
            </div>
        </div>
    </div>
{/if}

<style lang="scss">
    .landing-popover__container {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        z-index: 1003;
        display: flex;
        align-items: center;
        justify-content: center;

        .landing-popover__mask {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: rgba(0, 0, 0, 0.3);
        }

        .landing-popover__menu {
            position: relative;
            z-index: 1;
            min-width: 320px;
            max-width: 420px;
            background-color: var(--b3-theme-surface, #ffffff);
            border-radius: 8px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
            border: 1px solid var(--b3-theme-surface-lighter, #e0e0e0);
            overflow: hidden;

            .landing-popover__header {
                padding: 12px 16px 8px;
                border-bottom: 1px solid var(--b3-theme-surface-lighter, #f0f0f0);
                font-size: 13px;
                font-weight: 600;

                .landing-popover__target {
                    font-size: 11px;
                    color: var(--b3-theme-primary, #4285f4);
                    font-weight: normal;
                }
            }

            .landing-popover__list {
                padding: 6px 0;

                .landing-popover__item {
                    padding: 8px 16px;
                    cursor: pointer;
                    display: flex;
                    flex-direction: column;
                    gap: 2px;
                    transition: background-color 0.15s;

                    &:hover,
                    &--active {
                        background-color: var(--b3-theme-primary-lightest, rgba(66, 133, 244, 0.08));
                    }

                    .landing-popover__item-title {
                        font-size: 13px;
                        color: var(--b3-theme-on-surface, #333333);
                        font-weight: 500;
                    }

                    .landing-popover__item-desc {
                        font-size: 11px;
                        color: var(--b3-theme-on-surface-light, #888888);
                    }
                }
            }

            .landing-popover__footer {
                padding: 6px 16px;
                background-color: var(--b3-theme-surface-light, #fafafa);
                border-top: 1px solid var(--b3-theme-surface-lighter, #f0f0f0);
                font-size: 11px;
                color: var(--b3-theme-on-surface-light, #999999);
                text-align: right;
            }
        }
    }
</style>
