<script lang="ts">
    import { createEventDispatcher, onDestroy } from "svelte";
    import { EnvConfig } from "@/config/EnvConfig";

    export let visible: boolean = false;
    export let message: string = "";
    export let durationSeconds: number = 10;
    export let triggerCount: number = 0;

    $: i18n = EnvConfig.ins.i18n || {};
    $: resolvedMessage = message || i18n.sliceSuccessTip || "已成功吸收素材至正文";

    const dispatch = createEventDispatcher<{
        undo: void;
        dismiss: void;
    }>();

    let remainingSeconds: number = durationSeconds;
    let progressPercent: number = 100;
    let timer: any = null;

    // triggerCount 变化时即使已处于 visible=true 也会重置倒计时
    $: if (visible && triggerCount >= 0) {
        startCountdown();
    } else {
        clearTimer();
    }

    function startCountdown() {
        clearTimer();
        remainingSeconds = durationSeconds;
        progressPercent = 100;

        const startTime = Date.now();
        const totalMs = durationSeconds * 1000;

        timer = setInterval(() => {
            const elapsed = Date.now() - startTime;
            const remaining = Math.max(0, totalMs - elapsed);
            progressPercent = (remaining / totalMs) * 100;
            remainingSeconds = Math.ceil(remaining / 1000);

            if (remaining <= 0) {
                clearTimer();
                visible = false;
                dispatch("dismiss");
            }
        }, 100);
    }

    function clearTimer() {
        if (timer) {
            clearInterval(timer);
            timer = null;
        }
    }

    function handleUndo() {
        clearTimer();
        visible = false;
        dispatch("undo");
    }

    function handleDismiss() {
        clearTimer();
        visible = false;
        dispatch("dismiss");
    }

    onDestroy(() => {
        clearTimer();
    });
</script>

{#if visible}
    <div class="backlink-undo-snackbar" role="alert">
        <div class="snackbar-progress-bar" style="width: {progressPercent}%"></div>
        <div class="snackbar-content">
            <span class="snackbar-icon">↩</span>
            <span class="snackbar-message">{resolvedMessage}</span>
            <span class="snackbar-countdown">({remainingSeconds}s)</span>
        </div>
        <div class="snackbar-actions">
            <button class="b3-button b3-button--text snackbar-undo-btn" on:click={handleUndo}>
                {i18n.undoAction || "撤销"}
            </button>
            <button
                class="b3-button b3-button--cancel b3-tooltips b3-tooltips__n snackbar-close-btn"
                on:click={handleDismiss}
                aria-label={i18n.closeAction || "关闭"}
            >
                ✕
            </button>
        </div>
    </div>
{/if}

<style lang="scss">
    .backlink-undo-snackbar {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 1000;
        min-width: 320px;
        max-width: 460px;
        background-color: var(--b3-theme-surface, #ffffff);
        color: var(--b3-theme-on-surface, #333333);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
        border: 1px solid var(--b3-theme-surface-lighter, #e0e0e0);
        border-radius: 8px;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 16px;
        animation: snackbarSlideUp 0.25s ease-out;

        .snackbar-progress-bar {
            position: absolute;
            bottom: 0;
            left: 0;
            height: 3px;
            background-color: var(--b3-theme-primary, #4285f4);
            transition: width 0.1s linear;
        }

        .snackbar-content {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 13px;
            overflow: hidden;

            .snackbar-icon {
                font-size: 14px;
                color: var(--b3-theme-primary, #4285f4);
            }

            .snackbar-message {
                text-overflow: ellipsis;
                white-space: nowrap;
                overflow: hidden;
            }

            .snackbar-countdown {
                color: var(--b3-theme-on-surface-light, #888888);
                font-size: 11px;
            }
        }

        .snackbar-actions {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-left: 12px;

            .snackbar-undo-btn {
                font-weight: 600;
                color: var(--b3-theme-primary, #4285f4);
                cursor: pointer;
                padding: 4px 8px;
                font-size: 12px;

                &:hover {
                    background-color: var(--b3-theme-primary-lightest, rgba(66, 133, 244, 0.1));
                }
            }

            .snackbar-close-btn {
                cursor: pointer;
                padding: 2px 6px;
                font-size: 11px;
                opacity: 0.6;

                &:hover {
                    opacity: 1;
                }
            }
        }
    }

    @keyframes snackbarSlideUp {
        from {
            opacity: 0;
            transform: translateY(16px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
</style>
