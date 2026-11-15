import test from "node:test";
import assert from "node:assert/strict";
import {
    calculateSliceDiffWithIAL,
    checkIngestSecurityGuards,
    verifyNotebookIngestGuards,
    checkHeadingCascade,
    executeSliceIngest,
    executeMoveIngest,
} from "../src/service/backlink/backlink-ingest-service.ts";

test("calculateSliceDiffWithIAL correctly extracts plain text slice and preserves tail IAL", () => {
    const kramdown = '卡片盒笔记法强调在 24 小时内提纯闪念笔记，否则半衰期极短。{: id="20261115-abc" updated="20261115100000"}';
    const selectedText = "24 小时内提纯闪念笔记";

    const diff = calculateSliceDiffWithIAL(kramdown, selectedText);
    assert.equal(diff.extractedText, "24 小时内提纯闪念笔记");
    assert.equal(diff.isEmptyAfterExtraction, false);
    assert.ok(diff.updatedKramdown.includes("卡片盒笔记法强调在 ，否则半衰期极短。"));
    assert.ok(diff.updatedKramdown.includes('{: id="20261115-abc" updated="20261115100000"}'));
});

test("calculateSliceDiffWithIAL snaps to Markdown bold and strikethrough boundaries", () => {
    // 粗体对齐测试
    const boldKramdown = '今天讨论的**核心论点**非常重要。{: id="b-1"}';
    const selectedBold = "核心论点";

    const boldDiff = calculateSliceDiffWithIAL(boldKramdown, selectedBold);
    assert.equal(boldDiff.extractedText, "**核心论点**");
    assert.equal(boldDiff.isEmptyAfterExtraction, false);
    // 原块中的 ** 应该被干净移除，不残留 ****
    assert.ok(!boldDiff.updatedKramdown.includes("****"));
    assert.ok(boldDiff.updatedKramdown.includes("今天讨论的非常重要。"));

    // 删除线对齐测试
    const strikeKramdown = '废弃的方案是~~完全不可行~~的备选。{: id="s-1"}';
    const strikeDiff = calculateSliceDiffWithIAL(strikeKramdown, "完全不可行");
    assert.equal(strikeDiff.extractedText, "~~完全不可行~~");
    assert.ok(!strikeDiff.updatedKramdown.includes("~~~~"));
    assert.ok(strikeDiff.updatedKramdown.includes("废弃的方案是的备选。"));
});

test("calculateSliceDiffWithIAL flags empty block when selection covers entire body", () => {
    const kramdown = '这是一条独立的闪念灵感。{: id="single-1" memo="test"}';
    const selectedText = "这是一条独立的闪念灵感。";

    const diff = calculateSliceDiffWithIAL(kramdown, selectedText);
    assert.equal(diff.isEmptyAfterExtraction, true);
    assert.equal(diff.updatedKramdown, "");
    assert.equal(diff.extractedText, "这是一条独立的闪念灵感。");
});

test("calculateSliceDiffWithIAL handles invalid or unmatchable inputs safely", () => {
    // 空输入
    assert.deepEqual(calculateSliceDiffWithIAL("", "文本"), {
        updatedKramdown: "",
        extractedText: "文本",
        isEmptyAfterExtraction: false,
    });
    assert.deepEqual(calculateSliceDiffWithIAL("原文内容", ""), {
        updatedKramdown: "原文内容",
        extractedText: "",
        isEmptyAfterExtraction: false,
    });

    // 无法匹配
    const res = calculateSliceDiffWithIAL("原文内容{: id='1'}", "不存在的内容");
    assert.equal(res.isEmptyAfterExtraction, false);
    assert.equal(res.updatedKramdown, "原文内容{: id='1'}");
});

test("checkIngestSecurityGuards enforces read-only and cryptographic boundaries", async () => {
    // 1. 只读笔记本阻断
    const readOnlyConf = { conf: { closed: true, encrypted: false } };
    const normalConf = { conf: { closed: false, encrypted: false } };
    const readOnlyRes = checkIngestSecurityGuards(readOnlyConf, normalConf);
    assert.equal(readOnlyRes.allowed, false);
    assert.equal(readOnlyRes.reason, "read_only");

    // 2. 加密笔记本 -> 明文笔记本：阻断
    const cryptoConf = { conf: { closed: false, encrypted: true } };
    const cryptoBarrierRes = checkIngestSecurityGuards(cryptoConf, normalConf);
    assert.equal(cryptoBarrierRes.allowed, false);
    assert.equal(cryptoBarrierRes.reason, "crypto_barrier");

    // 3. 加密笔记本 -> 加密笔记本：允许
    const cryptoToCryptoRes = checkIngestSecurityGuards(cryptoConf, cryptoConf);
    assert.equal(cryptoToCryptoRes.allowed, true);

    // 4. 普通笔记本 -> 普通笔记本：允许
    const normalToNormalRes = checkIngestSecurityGuards(normalConf, normalConf);
    assert.equal(normalToNormalRes.allowed, true);

    // 5. verifyNotebookIngestGuards 异步获取配置校验
    const mockGetNotebookConf = async (boxId) => {
        if (boxId === "box-crypto") return { conf: { encrypted: true, closed: false } };
        if (boxId === "box-closed") return { conf: { encrypted: false, closed: true } };
        return { conf: { encrypted: false, closed: false } };
    };

    const asyncCryptoBarrier = await verifyNotebookIngestGuards("box-crypto", "box-plain", mockGetNotebookConf);
    assert.equal(asyncCryptoBarrier.allowed, false);
    assert.equal(asyncCryptoBarrier.reason, "crypto_barrier");

    const asyncClosedBarrier = await verifyNotebookIngestGuards("box-closed", "box-plain", mockGetNotebookConf);
    assert.equal(asyncClosedBarrier.allowed, false);
    assert.equal(asyncClosedBarrier.reason, "read_only");

    const asyncPass = await verifyNotebookIngestGuards("box-plain", "box-plain", mockGetNotebookConf);
    assert.equal(asyncPass.allowed, true);
});

test("checkHeadingCascade detects child blocks using API", async () => {
    // 模拟有 3 个子块的标题
    const mockGetChildren = async (id) => {
        if (id === "heading-with-children") {
            return ["child-1", "child-2", "child-3"];
        }
        return [];
    };

    const res1 = await checkHeadingCascade("heading-with-children", mockGetChildren);
    assert.equal(res1.hasChildren, true);
    assert.equal(res1.count, 3);
    assert.deepEqual(res1.childIds, ["child-1", "child-2", "child-3"]);

    const res2 = await checkHeadingCascade("heading-empty", mockGetChildren);
    assert.equal(res2.hasChildren, false);
    assert.equal(res2.count, 0);
    assert.deepEqual(res2.childIds, []);

    // 异常与空输入兜底
    const res3 = await checkHeadingCascade("", mockGetChildren);
    assert.equal(res3.hasChildren, false);

    const errorGetChildren = async () => {
        throw new Error("API network failure");
    };
    const res4 = await checkHeadingCascade("heading-err", errorGetChildren);
    assert.equal(res4.hasChildren, false);
});

test("executeSliceIngest inserts new block and updates or deletes source block", async () => {
    let insertedData = null;
    let updatedData = null;
    let deletedId = null;

    const mockApi = {
        getBlockKramdown: async (id) => ({
            kramdown: `前缀段落 提取句子 后缀段落{: id="${id}"}`,
        }),
        insertBlock: async (dataType, data, prevId, parentId) => {
            insertedData = { dataType, data, prevId, parentId };
            return {
                newBlockId: "new-block-999",
                transactions: [],
            };
        },
        updateBlock: async (dataType, data, id) => {
            updatedData = { dataType, data, id };
            return true;
        },
        deleteBlock: async (id) => {
            deletedId = id;
            return true;
        },
    };

    // 1. 部分提取：调用 insertBlock + updateBlock
    const res1 = await executeSliceIngest({
        sourceBlockId: "src-1",
        selectedText: "提取句子",
        targetPreviousId: "target-prev-1",
        apiOverrides: mockApi,
    });

    assert.equal(res1.success, true);
    assert.equal(res1.mode, "slice");
    assert.equal(res1.newBlockId, "new-block-999");
    assert.equal(res1.wasDeleted, false);
    assert.equal(insertedData?.data, "提取句子");
    assert.equal(updatedData?.id, "src-1");
    assert.ok(updatedData?.data.includes("前缀段落  后缀段落"));

    // 2. 全选抽空：调用 insertBlock + deleteBlock
    const mockApiForFull = {
        ...mockApi,
        getBlockKramdown: async (id) => ({
            kramdown: `整块全部内容{: id="${id}"}`,
        }),
    };
    const res2 = await executeSliceIngest({
        sourceBlockId: "src-full",
        selectedText: "整块全部内容",
        targetParentId: "target-parent-1",
        apiOverrides: mockApiForFull,
    });

    assert.equal(res2.success, true);
    assert.equal(res2.wasDeleted, true);
    assert.equal(deletedId, "src-full");
});

test("executeMoveIngest performs moveBlock operation correctly", async () => {
    let movedArgs = null;
    const mockApi = {
        moveBlock: async (id, prevId, parentId) => {
            movedArgs = { id, prevId, parentId };
            return true;
        },
    };

    const res = await executeMoveIngest({
        sourceBlockId: "move-src-1",
        targetPreviousId: "target-prev-2",
        apiOverrides: mockApi,
    });

    assert.equal(res.success, true);
    assert.equal(res.mode, "move");
    assert.equal(movedArgs?.id, "move-src-1");
    assert.equal(movedArgs?.prevId, "target-prev-2");
});
