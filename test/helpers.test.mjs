import assert from 'node:assert/strict';
import { test } from 'node:test';
import DTL from 'dtl-js';

function make(definitions, options) {
    const engine = new DTL(options);
    engine.add_helpers(definitions);
    return (expression, data, more) => engine.apply(data, `(: ${expression} :)`, undefined, more);
}

test('helpers are chosen by their first argument', () => {
    const run = make({
        kind: {
            meta: { syntax: 'kind(value)' },
            aliases: ['sort_of'],
            string: (...args) => ['string', args.length],
            'array, object': () => ['container'],
            '*': (...args) => ['other', args.length],
        },
        length: { number: () => 'mine' },
    });
    assert.deepEqual(run("kind('a' 1)"), ['string', 2]);
    assert.deepEqual(run('sort_of([1])'), ['container']);
    assert.deepEqual(run('kind($.)', { a: 1 }), ['container']);
    assert.deepEqual(run('kind()'), ['other', 0]);
    assert.deepEqual(run('kind($missing)'), ['other', 1]);
    assert.deepEqual(run("[length(5) length('four')]"), ['mine', 4]);
    assert.throws(() => DTL.apply(1, '(: kind() :)'), /unknown helper/);
});

test('helpers for all programs go on DTL itself', () => {
    DTL.add_helpers({ twice_for_all: (number) => number * 2 });
    assert.equal(DTL.apply(4, '(: twice_for_all($.) :)'), 8);
});

test('a helper can be replaced at any time', () => {
    const engine = new DTL();
    engine.add_helpers({
        version: () => {
            engine.add_helpers({ version: () => 3 });
            return 2;
        },
    });
    assert.deepEqual(engine.apply(1, '(: [version() version()] :)'), [2, 2]);
    assert.equal(engine.apply(1, '(: version() :)'), 3);
});

test('a call has the context, and can run transforms', () => {
    const run = make({
        user: { wants_call: true, '*': (call) => call.context?.user },
        both: {
            wants_call: true,
            '*': (call, list, transform) => list.map((item) => call.transform(item, transform)),
        },
    });
    assert.equal(run('user()', 1, { context: { user: 'jay' } }), 'jay');
    assert.equal(run('user()', 1), undefined);
    assert.deepEqual(run("both([1 2] '(: $. + 1 :)')"), [2, 3]);
    const nested = `both([1 2] "(: both([10 20] '(: $. + 1 :)') :)")`;
    assert.deepEqual(run(nested), [[11, 21], [11, 21]]);
    const named = { out: "(: both($. 'more') :)", more: { n: '(: $. :)' } };
    const engine = new DTL();
    engine.add_helpers({
        both: { wants_call: true, array: (call, list, name) => call.transform(list[0], name) },
    });
    assert.deepEqual(engine.apply([5], named), { n: 5 });
});

test('a call ends with the helper', () => {
    let kept;
    const run = make({ keep: { wants_call: true, '*': (call) => { kept = call; } } });
    run('keep()', 1, { context: 1 });
    assert.throws(() => kept.transform(1, '(: 1 :)'), /is over/);
    assert.equal(kept.context, undefined);
});

test('helpers can use DTL themselves', () => {
    const run = make({
        inside: (number) => DTL.apply({ number }, '(: $number * 2 :)'),
        broken: () => {
            try {
                DTL.apply(1, '(: 1 + :)');
            } catch (error) {
                return error.code;
            }
        },
    });
    assert.deepEqual(run("map([1 2] '(: inside($item) :)')"), [2, 4]);
    assert.equal(run('broken()'), 'parse');
});

test('exceptions come out as they are, or can be caught by a helper', () => {
    const problem = new Error('no connection');
    let calls = 0;
    const run = make({
        query: () => {
            calls += 1;
            throw problem;
        },
        attempt: {
            wants_call: true,
            '*': (call, transform) => {
                try {
                    return call.transform(null, transform);
                } catch (error) {
                    return error.code ?? error.message;
                }
            },
        },
        endless: () => {
            const loop = [];
            loop.push(loop);
            return loop;
        },
        fails: () => {
            throw undefined;
        },
    });
    assert.throws(() => run('[query() query()]'), (error) => error === problem);
    assert.equal(calls, 1);
    assert.equal(run("attempt('(: query() :)')"), 'no connection');
    assert.equal(run("attempt('(: 1 + :)')"), 'parse');
    assert.equal(run("attempt('(: 2 :)')"), 2);
    assert.throws(() => run('endless()'), (error) => error.code === 'too_deep');
    assert.equal(run("attempt('(: endless() :)')"), 'too_deep');
    let threw = false;
    try {
        run('fails()');
    } catch {
        threw = true;
    }
    assert.ok(threw);
});

test('wrong definitions are reported', () => {
    const engine = new DTL();
    assert.throws(() => engine.add_helpers({ a: 1 }), /must be a function or an object/);
    assert.throws(() => engine.add_helpers({ a: null }), TypeError);
    assert.throws(() => engine.add_helpers({ a: { string: 1 } }), /must have a function/);
    assert.throws(() => engine.add_helpers({ a: { text: () => 1 } }), /not a type/);
    assert.throws(() => engine.add_helpers({ a: { wants_options: true, '*': () => 1 } }), /wants_call/);
});
