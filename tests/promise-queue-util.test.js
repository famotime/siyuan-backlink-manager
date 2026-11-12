import test from "node:test";
import assert from "node:assert/strict";

import { createKeyedPromiseQueue } from "../src/utils/promise-queue-util.ts";

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

async function settleMicrotasks() {
    // 串行链经由 promise then 链启动，等待数个微任务节拍后断言中间态
    await new Promise((resolve) => setTimeout(resolve, 0));
}

test("同一 key 的任务严格串行执行", async () => {
    const queue = createKeyedPromiseQueue();
    const order = [];
    const gate = deferred();

    const p1 = queue.run("key", async () => {
        order.push("task-1-start");
        await gate.promise;
        order.push("task-1-end");
        return 1;
    });
    const p2 = queue.run("key", async () => {
        order.push("task-2-start");
        return 2;
    });

    // 后发任务必须等前序任务完成后才开始
    await settleMicrotasks();
    assert.deepEqual(order, ["task-1-start"]);

    gate.resolve();
    assert.deepEqual(await Promise.all([p1, p2]), [1, 2]);
    assert.deepEqual(order, ["task-1-start", "task-1-end", "task-2-start"]);
});

test("不同 key 的任务并行执行", async () => {
    const queue = createKeyedPromiseQueue();
    const order = [];
    const gate = deferred();

    const p1 = queue.run("key-a", async () => {
        await gate.promise;
        order.push("a");
    });
    const p2 = queue.run("key-b", async () => {
        order.push("b");
    });

    await p2;
    assert.deepEqual(order, ["b"]);
    gate.resolve();
    await p1;
    assert.deepEqual(order, ["b", "a"]);
});

test("前序任务失败不阻断后序任务", async () => {
    const queue = createKeyedPromiseQueue();

    const failing = queue.run("key", async () => {
        throw new Error("boom");
    });
    const following = queue.run("key", async () => "ok");

    await assert.rejects(failing, /boom/);
    assert.equal(await following, "ok");
});

test("对象 key（如 DOM 元素）按引用区分", async () => {
    const queue = createKeyedPromiseQueue();
    const elementA = {};
    const elementB = {};
    const order = [];
    const gate = deferred();

    const p1 = queue.run(elementA, async () => {
        await gate.promise;
        order.push("a1");
    });
    const p2 = queue.run(elementB, async () => {
        order.push("b1");
    });
    const p3 = queue.run(elementA, async () => {
        order.push("a2");
    });

    await settleMicrotasks();
    assert.deepEqual(order, ["b1"]);
    gate.resolve();
    await Promise.all([p1, p3]);
    assert.deepEqual(order, ["b1", "a1", "a2"]);
});

test("任务落定后链表被摘除（不长期持有引用）", async () => {
    const queue = createKeyedPromiseQueue();
    const result = await queue.run("key", async () => "done");
    assert.equal(result, "done");
    // 落定后再排入的新任务无需等待，直接执行
    const order = [];
    await queue.run("key", async () => order.push("fresh"));
    assert.deepEqual(order, ["fresh"]);
});
