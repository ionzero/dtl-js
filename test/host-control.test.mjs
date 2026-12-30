import assert from 'node:assert/strict';
import { test } from 'node:test';
import DTL from 'dtl-js';

function run(data, expression, options) {
    return DTL.apply(DTL.host_control(data), `(: ${expression} :)`, undefined, options);
}

test('only what is used is read', () => {
    const seen = [];
    const data = {
        get used() {
            seen.push('used');
            return { a: 1, b: { c: 2 } };
        },
        get unused() {
            throw new Error('this must not be read');
        },
    };
    assert.equal(run(data, '$used.b.c'), 2);
    assert.ok(seen.length > 0);
    assert.deepEqual(run(data, 'keys($.)'), ['used', 'unused']);
});

test('data that is made when it is needed', () => {
    const asked = [];
    // Stands for something like a table in a database.
    const rows = new Proxy([], {
        get(target, name) {
            if (name === 'length') {
                return 1000;
            }
            if (!/^\d+$/.test(name)) {
                return undefined;
            }
            asked.push(Number(name));
            return { id: Number(name) };
        },
        getOwnPropertyDescriptor(target, name) {
            if (name === 'length') {
                return Reflect.getOwnPropertyDescriptor(target, name);
            }
            return { value: undefined, configurable: true, enumerable: true };
        },
        // Says that this is not a plain list, so that it is not copied at once.
        getPrototypeOf: () => null,
    });
    assert.equal(run({ rows }, '$rows.500.id'), 500);
    assert.equal(run({ rows }, 'length($rows)'), 1000);
    assert.deepEqual([...new Set(asked)], [500]);
});

test('it gives the same results as a copy', () => {
    const wide = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`k${i}`, i]));
    const data = { wide, list: [[1, 2], [3]], date: new Date(0), bytes: new Uint8Array([1]), no: null };
    for (const expression of [
        '$.',
        'keys($wide)',
        '$wide.k99',
        '$list.1.0',
        '$list.nope',
        '$wide.0',
        '$date',
        '$bytes',
        '$no.x',
        "map($list '(: length($item) :)')",
    ]) {
        const copied = DTL.apply(data, `(: ${expression} :)`);
        assert.deepStrictEqual(run(data, expression), copied, expression);
    }
    assert.equal(run('text', 'length($.)'), 4);
    assert.equal(run(undefined, '$.a'), undefined);
});

test('an exception from the data comes out', () => {
    const problem = new Error('disk on fire');
    const data = {
        get broken() {
            throw problem;
        },
        fine: 1,
    };
    assert.throws(() => run(data, '$broken'), (error) => error === problem);
    assert.equal(run(data, '$fine'), 1);
});
