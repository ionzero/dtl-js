// WebAssembly cannot clean up after an exception that it did not expect. These tests make
// sure that everything goes on after one.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import DTL from 'dtl-js';

// Tries something with almost no stack left, and then with a little more each time, until
// it works. Gives everything that went wrong until then.
function run_with_little_stack(action) {
    const problems = [];
    let has_worked = false;
    function deeper() {
        try {
            deeper();
        } catch {
            // This is as deep as it gets.
        }
        if (!has_worked) {
            try {
                action();
                has_worked = true;
            } catch (error) {
                problems.push(error);
            }
        }
    }
    deeper();
    return problems;
}

test('engines, helpers and prepared values survive', () => {
    const engine = new DTL({ timezone: 'Asia/Tokyo' });
    engine.add_helpers({ triple: (number) => number * 3 });
    const rate = DTL.prepare({ usd: 2 });
    const transform = "(: [triple($usd) strftime('%H' 0)] :)";
    const right = [6, '09'];
    assert.deepEqual(engine.apply(rate, transform), right);
    const nested = `(: ${'('.repeat(60)}1${')'.repeat(60)} :)`;
    const problems = run_with_little_stack(() => engine.apply(rate, nested));
    // Some fail before DTL starts, and others while it runs, which is what this is about.
    assert.ok(problems.some((problem) => problem?.code === 'internal'));
    assert.deepEqual(engine.apply(rate, transform), right);
    assert.deepEqual(engine.apply(rate, transform), right);
});

test('a helper that never stops calling itself', () => {
    const engine = new DTL();
    engine.add_helpers({ again: () => engine.apply(1, '(: again() :)') });
    assert.throws(() => engine.apply(1, '(: again() :)'), /call stack/);
    assert.equal(engine.apply(1, '(: $. + 1 :)'), 2);
});

test('memory is freed', { skip: !globalThis.gc && 'needs --expose-gc' }, async () => {
    const before = process.memoryUsage().arrayBuffers + process.memoryUsage().external;
    for (let i = 0; i < 200; i++) {
        DTL.prepare('x'.repeat(5_000_000));
        if (i % 10 === 0) {
            globalThis.gc();
            // The garbage collector reports what it removed between tasks.
            await new Promise((resolve) => setTimeout(resolve, 5));
        }
    }
    const after = process.memoryUsage().arrayBuffers + process.memoryUsage().external;
    assert.ok(after - before < 300_000_000, `${after - before} bytes more`);
});
