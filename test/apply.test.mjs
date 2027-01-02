import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import DTL from 'dtl-js';

// Runs one expression.
function run(expression, data, options) {
    return DTL.apply(data, `(: ${expression} :)`, undefined, options);
}

function has_code(code) {
    return (error) => error instanceof DTL.Error && error.code === code;
}

const FOREVER = "repeat(1000000000000 1 '(: $. + 1 :)')";

test('import and require give the same DTL', () => {
    assert.equal(createRequire(import.meta.url)('dtl-js'), DTL);
});

test('transforms can be text or named', () => {
    assert.equal(DTL.apply({ price: 2.5 }, '(: $price * 2 :)'), 5);
    const named = { out: '(: $. -> other :)', other: { n: '(: $. + 1 :)' } };
    assert.deepEqual(DTL.apply(5, named), { n: 6 });
    assert.deepEqual(DTL.apply(5, named, 'other'), { n: 6 });
    assert.deepEqual(DTL.apply(5, named, null), { n: 6 });
    assert.deepEqual(DTL.apply_transform(5, named), { n: 6 });
    assert.deepEqual(new DTL().apply_transform(5, named), { n: 6 });
});

test('results can be JSON with every digit', () => {
    assert.equal(DTL.apply_json({ z: 1, a: [0.1, null] }, '(: $. :)'), '{"z":1,"a":[0.1,null]}');
    assert.equal(DTL.apply_json(null, '(: $missing :)'), undefined);
    assert.equal(DTL.apply_json(12345678901234567890n, '(: $. + 0.5 :)'), '12345678901234567890.5');
});

test('errors say what kind they are', () => {
    assert.throws(() => run('1 +'), has_code('parse'));
    assert.throws(() => run("'a' =~ /(/"), has_code('regex'));
    assert.throws(() => run('nope()'), has_code('unknown_helper'));
    assert.throws(() => run('$a.b', {}, { tetchy: true }), has_code('tetchy'));
    assert.throws(() => run('1', 1, { timezone: 'America/Dever' }), has_code('timezone'));
    assert.throws(() => new DTL({ timezone: 'America/Dever' }), has_code('timezone'));
    assert.throws(() => run("$. -> 'out'", 1, { depth: 3 }), has_code('too_deep'));
    // DTL 6 took the depth like this.
    assert.throws(() => run("$. -> 'out'", 1, 3), has_code('too_deep'));
});

test('limits', () => {
    assert.throws(() => run(FOREVER, 1, { time_limit_ms: 20 }), has_code('time_limit'));
    assert.throws(() => run(FOREVER, 1, { time_limit_ms: 0.001 }), has_code('time_limit'));
    const hard = 'a'.repeat(50) + '!';
    const options = { regex_time_limit_ms: 5 };
    assert.throws(() => run('$. =~ /(a+)+$/', hard, options), has_code('regex_time_limit'));
    const long = `length(repeat(2000 '' '(: $. & "x" :)'))`;
    assert.throws(() => run(long, 1, { max_value_size: 1000 }), has_code('too_large'));
    assert.equal(run(long, 1, { max_value_size: null }), 2000);
});

test('too much data does not break anything', () => {
    const large = `repeat(30 'xxxxxxxxxxxxxxxx' '(: $. & $. :)')`;
    assert.throws(() => run(large), has_code('too_large'));
    assert.equal(run('1 + 1'), 2);
});

test('wrong options are reported', () => {
    const wrong = [
        { time_limit_ms: 0 },
        { time_limit_ms: '1' + '' },
        { max_value_size: -1 },
        { max_total_size: NaN },
        { debug: 1 },
        { warn: 1 },
        { tetchy: 1 },
        { timezone: 1 },
        { time_limit: 1 },
        { toString: 1 },
    ];
    // Text that is a number is a number to JavaScript, and that one is allowed.
    wrong.splice(1, 1);
    for (const options of wrong) {
        assert.throws(() => new DTL(options), TypeError, JSON.stringify(options));
        assert.throws(() => run('1', 1, options), TypeError, JSON.stringify(options));
    }
    assert.throws(() => run('1', 1, { return_bignumbers: true }), /use bigint/);
});

test('options are for the engine or for one run', () => {
    const engine = new DTL({ tetchy: true, timezone: 'Asia/Kolkata' });
    assert.throws(() => engine.apply({}, '(: $a.b :)'), has_code('tetchy'));
    assert.equal(engine.apply({}, '(: $a.b :)', undefined, { tetchy: false }), undefined);
    const clock = "(: strftime('%H:%M' 0) :)";
    assert.equal(engine.apply(1, clock), '05:30');
    assert.equal(engine.apply(1, clock, undefined, { timezone: 'UTC' }), '00:00');
    assert.equal(engine.apply(1, clock, undefined, { timezone: undefined }), '05:30');
});

test('old names work, and give a warning', () => {
    const advice = '$index is deprecated, use @index: (: $index :)';
    const seen = [];
    const engine = new DTL({ warn: (text) => seen.push(text) });
    const old = "(: map($. '(: $index :)') :)";
    assert.deepEqual(engine.apply([5, 6], old), [0, 1]);
    assert.deepEqual(engine.apply([5, 6], old), [0, 1]);
    assert.deepEqual(seen, [advice]);
    // Without a function, it goes to the console.
    const usual = console.warn;
    try {
        console.warn = (text) => seen.push(text);
        new DTL().apply([5], old);
    } finally {
        console.warn = usual;
    }
    assert.equal(seen[1], `DTL: ${advice}`);
});

test('the host provides time, chance and debugging', () => {
    const noon = () => Date.UTC(2026, 6, 1, 12);
    assert.equal(run("strftime('%F %H' now())", 1, { clock: noon, timezone: 'UTC' }), '2026-07-01 12');
    const sevens = (count) => new Uint8Array(count).fill(7);
    assert.deepEqual([...run('random_bytes(3)', 1, { random: sevens })], [7, 7, 7]);
    const seen = [];
    run("debug('here' [1])", 1, { debug: (label, value) => seen.push([label, value]) });
    assert.deepEqual(seen, [['here', [1]]]);
    const engine = new DTL();
    engine.set_debug_function((label) => seen.push(label));
    engine.apply(1, "(: debug('later' 1) :)");
    assert.equal(seen[1], 'later');
    // Without those, these come from the system.
    assert.ok(Math.abs(run('now()') - Date.now()) < 1000);
    assert.notDeepEqual(run('random_bytes(16)'), run('random_bytes(16)'));
});

test('an exception from a callback comes out', () => {
    const problem = new RangeError('oh no');
    function fail() {
        throw problem;
    }
    function is_problem(error) {
        return error === problem;
    }
    assert.throws(() => run("debug('a' 1)", 1, { debug: fail }), is_problem);
    assert.throws(() => run('now()', 1, { clock: fail }), is_problem);
    assert.throws(() => run('random_bytes(3)', 1, { random: fail }), is_problem);
    assert.throws(() => run('random_bytes(3)', 1, { random: () => [1] }), TypeError);
    assert.equal(run('1 + 1'), 2);
});

test('validate', () => {
    const report = DTL.validate({ out: '(: 1 + :)', b: ['(: nope(uc($a)) :)'] });
    assert.deepEqual(report, {
        errors: [
            {
                path: '$.out',
                expression: ' 1 + ',
                message: 'unexpected end of expression',
                line: 1,
                column: 6,
            },
        ],
        warnings: [
            { path: '$.b[0]', expression: ' nope(uc($a)) ', message: 'unknown helper nope()' },
        ],
        helpers: ['nope', 'uc'],
    });
    const engine = new DTL();
    engine.add_helpers({ nope: () => 1 });
    assert.deepEqual(engine.validate('(: nope() :)').warnings, []);
});

test('version', () => {
    const { version } = createRequire(import.meta.url)('../package.json');
    assert.equal(DTL.version, version);
    assert.match(DTL.core_version, /^7\.\d+\.\d+/);
});
