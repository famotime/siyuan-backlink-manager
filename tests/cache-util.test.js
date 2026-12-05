import test from "node:test";
import assert from "node:assert/strict";
import { CacheUtil } from "../src/utils/cache-util.ts";

test("CacheUtil.popByPrefix returns unwrapped non-expired values and removes all matched keys", () => {
    const cache = new CacheUtil();
    cache.set("tab_doc1", "doc1", 60_000);
    cache.set("tab_doc2", "doc2", 60_000);
    cache.set("tab_expired", "old", -100);
    cache.set("other_key", "stay", 60_000);

    const popped = cache.popByPrefix("tab_");
    assert.deepEqual(popped.sort(), ["doc1", "doc2"]);
    assert.equal(cache.get("tab_doc1"), null);
    assert.equal(cache.get("tab_doc2"), null);
    assert.equal(cache.get("tab_expired"), null);
    assert.equal(cache.get("other_key"), "stay");
});
