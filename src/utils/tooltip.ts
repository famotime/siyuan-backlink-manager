// 反链面板 tooltip 统一封装：基于思源 aria-label + b3-tooltips 机制
// 约束：单行短文案（≤12 字）

/**
 * 由分页进度文本（如 "2/3"）生成完整语义 tooltip
 * @param progressText 进度文本，格式 "当前/总数"
 * @returns "第 X 条 / 共 N 条反链"；无法解析时返回空串
 */
export function buildBacklinkProgressTooltip(progressText = "", i18n: Record<string, string> = {}): string {
    const match = /(\d+)\s*\/\s*(\d+)/.exec(String(progressText || ""));
    if (!match) {
        return "";
    }
    const template = i18n?.backlinkProgressTooltip || "第 ${x} 条 / 共 ${y} 条反链";
    return template.replace("${x}", match[1]).replace("${y}", match[2]);
}
