import assert from 'node:assert/strict';
import { test } from 'node:test';
import DTL from 'dtl-js';

function round_trip(data, options) {
    return DTL.apply({ data }, '(: $data :)', undefined, options);
}

test('data comes back as it was', () => {
    const all = [
        true,
        false,
        0,
        -1,
        2 ** 31,
        -(2 ** 31) - 1,
        2 ** 53,
        0.1,
        1e300,
        5e-324,
        '',
        'short',
        'short é',
        'long enough to use the encoder of the browser é 日本 😀',
        [],
        [[1], [2, [3]]],
        {},
        { a: { b: null }, '': 1, 'é 😀': 2 },
        [{ id: 1, name: 'x' }, { name: 'y', id: 2, more: 3 }],
        new Uint8Array([0, 255]),
    ];
    for (const data of all) {
        assert.deepStrictEqual(round_trip(data), data);
    }
    assert.deepStrictEqual(round_trip(all), all);
    assert.deepStrictEqual(Object.keys(round_trip({ z: 1, a: 1 })), ['z', 'a']);
});

test('text of every length around where the method changes', () => {
    for (let length = 28; length < 36; length++) {
        for (const character of ['x', 'é', '日', '😀']) {
            const text = 'a'.repeat(length) + character;
            assert.equal(round_trip(text), text);
        }
    }
});

test('large data', () => {
    const text = 'é'.repeat(3_000_000);
    assert.equal(round_trip(text), text);
    const list = Array.from({ length: 200_000 }, (_, i) => ({ id: i, name: `n${i}` }));
    assert.deepStrictEqual(round_trip(list), list);
});

test('undefined and null', () => {
    assert.equal(DTL.apply(undefined, '(: $. :)'), undefined);
    assert.deepStrictEqual(DTL.apply([undefined, null], '(: $. :)'), [undefined, null]);
    assert.equal('a' in DTL.apply({ a: undefined }, '(: $. :)'), true);
});

test('what JSON.stringify converts is converted the same way', () => {
    const date = new Date(0);
    class Money {
        constructor() {
            this.amount = 5;
        }
        get text() {
            return '5 euro';
        }
    }
    const data = { date, money: new Money(), run() {}, symbol: Symbol('x'), map: new Map([[1, 2]]) };
    const result = round_trip(data);
    assert.deepStrictEqual(result, {
        date: '1970-01-01T00:00:00.000Z',
        money: { amount: 5 },
        run: undefined,
        symbol: undefined,
        map: {},
    });
    assert.deepStrictEqual(round_trip([1, , 3]), [1, undefined, 3]);
    assert.deepStrictEqual(round_trip(Buffer.from('hi')), new Uint8Array([104, 105]));
    assert.deepStrictEqual(round_trip(new Uint8Array([7]).buffer), new Uint8Array([7]));
    assert.equal(round_trip('a\ud800b'), 'a\ufffdb');
    assert.equal(round_trip(NaN), undefined);
    assert.equal(round_trip(Infinity), undefined);
});

test('numbers that JavaScript cannot hold', () => {
    const large = 12345678901234567890n;
    assert.equal(round_trip(large, { bigint: true }), large);
    assert.equal(round_trip(large), Number(large));
    assert.equal(DTL.apply(large, '(: $. + 1 :)', undefined, { bigint: true }), large + 1n);
    assert.equal(round_trip(5n, { bigint: true }), 5);
    assert.equal(DTL.apply(0.1, '(: $. + 0.2 :)'), 0.3);
    assert.equal(DTL.apply(1, '(: $. / 3 :)', undefined, { bigint: true }), 1 / 3);
});

test('a key cannot change what an object is', () => {
    const data = JSON.parse('{"__proto__": {"admin": true}, "constructor": 1}');
    const result = round_trip(data);
    assert.equal(result.admin, undefined);
    assert.equal(Object.getPrototypeOf(result), Object.prototype);
    assert.equal(JSON.stringify(result), JSON.stringify(data));
    assert.equal(DTL.apply({}, '(: $constructor :)'), undefined);
    assert.equal(DTL.apply(DTL.host_control({}), '(: $constructor.name :)'), undefined);
});

test('data that contains itself is an error', () => {
    const loop = {};
    loop.loop = loop;
    assert.throws(() => round_trip(loop), (error) => error.code === 'too_deep');
    let deep = 1;
    for (let i = 0; i < 400; i++) {
        deep = [deep];
    }
    assert.deepStrictEqual(round_trip(deep), deep);
});

test('results are always a copy', () => {
    const data = { a: [1] };
    const result = DTL.apply(data, '(: $a :)');
    assert.notEqual(result, data.a);
    result.push(2);
    assert.deepStrictEqual(data, { a: [1] });
});

test('prepared values', () => {
    const rates = { usd: 2 };
    const prepared = DTL.prepare(rates);
    rates.usd = 3;
    assert.equal(DTL.apply({ rates: prepared, n: 5 }, '(: $n * $rates.usd :)'), 10);
    assert.equal(DTL.apply(prepared, DTL.prepare({ out: '(: $usd :)' })), 2);
    const engine = new DTL();
    engine.add_helpers({ rates: () => prepared });
    assert.equal(engine.apply(1, '(: rates().usd :)'), 2);
});
