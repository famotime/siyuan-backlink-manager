import test from "node:test";
import assert from "node:assert/strict";

import {
    criteriaJsonReplacer,
    normalizeCriteriaQueryParamsSets,
} from "../src/service/setting/criteria-serialize.ts";

test("criteriaJsonReplacer 将 Set 序列化为数组（而非默认的 {}）", () => {
    const criteria = {
        queryParams: {
            backlinkKeywordStr: "",
            includeDocumentIds: new Set(["doc-1", "doc-2"]),
            excludeDocumentIds: new Set(),
        },
    };

    const json = JSON.stringify(criteria, criteriaJsonReplacer);

    assert.match(json, /"includeDocumentIds":\["doc-1","doc-2"\]/);
    assert.match(json, /"excludeDocumentIds":\[\]/);
    assert.doesNotMatch(json, /"includeDocumentIds":\{\}/);
});

test("normalizeCriteriaQueryParamsSets 把集合数组还原为 Set，已是 Set 的字段保持原样", () => {
    const queryParams = {
        includeDocumentIds: ["doc-1", "doc-2"],
        excludeDocumentIds: new Set(["doc-3"]),
        includeRelatedDefBlockIds: ["block-1"],
        unrelatedField: ["keep-array"],
    };

    normalizeCriteriaQueryParamsSets(queryParams);

    assert.ok(queryParams.includeDocumentIds instanceof Set);
    assert.deepEqual(Array.from(queryParams.includeDocumentIds), ["doc-1", "doc-2"]);
    assert.ok(queryParams.excludeDocumentIds instanceof Set);
    assert.deepEqual(Array.from(queryParams.excludeDocumentIds), ["doc-3"]);
    assert.ok(queryParams.includeRelatedDefBlockIds instanceof Set);
    assert.ok(Array.isArray(queryParams.unrelatedField));
});

test("round-trip：序列化 → 解析 → 还原 后集合内容保持一致", () => {
    const original = {
        queryParams: {
            backlinkBlockSortMethod: "modifiedDesc",
            includeDocumentIds: new Set(["doc-a", "doc-b"]),
            excludeDocumentIds: new Set(["doc-c"]),
        },
    };

    const persisted = JSON.parse(JSON.stringify(original, criteriaJsonReplacer));
    normalizeCriteriaQueryParamsSets(persisted.queryParams);

    assert.ok(persisted.queryParams.includeDocumentIds instanceof Set);
    assert.deepEqual(
        Array.from(persisted.queryParams.includeDocumentIds),
        Array.from(original.queryParams.includeDocumentIds),
    );
    assert.deepEqual(
        Array.from(persisted.queryParams.excludeDocumentIds),
        Array.from(original.queryParams.excludeDocumentIds),
    );
});

test("变更检测：仅集合内容变化时，带 replacer 的序列化结果不同（此前恒等导致漏持久化）", () => {
    const before = {
        queryParams: { includeDocumentIds: new Set(["doc-1"]) },
    };
    const after = {
        queryParams: { includeDocumentIds: new Set(["doc-1", "doc-2"]) },
    };

    const beforeJson = JSON.stringify(before, criteriaJsonReplacer);
    const afterJson = JSON.stringify(after, criteriaJsonReplacer);

    assert.notEqual(beforeJson, afterJson);
});
