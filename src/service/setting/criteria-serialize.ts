/**
 * 反链筛选条件持久化的纯序列化工具（无 DOM / API 依赖，可独立单测）。
 *
 * 背景：JSON.stringify 会把 Set 序列化为 {}，导致 include/exclude 类集合字段
 * 在持久化与变更检测中被静默丢弃。统一约定：落盘 / 比较时以数组表示集合，
 * 读取端再还原为 Set。
 */

// 反链筛选条件中声明为 Set 的字段名（读取端据此把数组还原为 Set）
export const CRITERIA_SET_FIELD_KEYS = [
    "includeDocumentIds",
    "excludeDocumentIds",
    "includeRelatedDefBlockIds",
    "excludeRelatedDefBlockIds",
] as const;

/** JSON.stringify 的 replacer：Set 序列化为数组 */
export function criteriaJsonReplacer(_key: string, value: any) {
    if (value instanceof Set) {
        return Array.from(value);
    }
    return value;
}

/** 把（块属性反序列化出的）集合数组还原为 Set；已是 Set 的字段保持原样 */
export function normalizeCriteriaQueryParamsSets(queryParams: any) {
    if (!queryParams) {
        return;
    }
    for (const key of CRITERIA_SET_FIELD_KEYS) {
        if (Array.isArray(queryParams[key])) {
            queryParams[key] = new Set(queryParams[key]);
        }
    }
}
