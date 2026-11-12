import test from "node:test";
import assert from "node:assert/strict";

import { createGenerationToken } from "../src/utils/async-generation.ts";

test("createGenerationToken: 新取号会使旧代号过期", () => {
    const token = createGenerationToken();

    const first = token.next();
    assert.equal(token.isCurrent(first), true);

    const second = token.next();
    assert.equal(token.isCurrent(first), false);
    assert.equal(token.isCurrent(second), true);
});

test("createGenerationToken: invalidate 使全部在途流程过期", () => {
    const token = createGenerationToken();

    const generation = token.next();
    token.invalidate();
    assert.equal(token.isCurrent(generation), false);
});

test("createGenerationToken: 代号严格单调递增", () => {
    const token = createGenerationToken();

    const a = token.next();
    const b = token.next();
    const c = token.invalidate();
    assert.ok(a < b);
    assert.ok(b < c);
});
