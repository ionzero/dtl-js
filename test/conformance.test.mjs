// Runs the transforms that every implementation of DTL must pass, with the data copied
// and with it left in place, in the file for Node and in the one for browsers.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import DTL from 'dtl-js';

const inline = createRequire(import.meta.url)('dtl-js/inline');

function read(name) {
    return readFileSync(new URL(`conformance/${name}`, import.meta.url), 'utf8');
}

// Reads what JSON cannot hold, which is marked with {"$t": ...}.
function from_record(data) {
    if (Array.isArray(data)) {
        return data.map(from_record);
    }
    if (typeof data !== 'object' || data === null) {
        return data;
    }
    switch (data.$t) {
        case 'undef':
        case 'num':
            return undefined;
        case 'big':
            // Those that have a fraction are not exact, which does not matter to agree().
            return /^-?\d+$/.test(data.v) ? BigInt(data.v) : Number(data.v);
        case 'bytes':
            return Uint8Array.from(data.v);
        case 'regex':
            return `/${data.v[0]}/${data.v[1]}`;
    }
    const fields = {};
    for (const [key, field] of Object.entries(data)) {
        fields[key] = from_record(field);
    }
    return fields;
}

// Compares as the test of the core does: a field that is undefined is the same as none,
// and so is null.
function agree(ours, theirs) {
    if (ours === undefined || ours === null) {
        return theirs === undefined || theirs === null;
    }
    if (typeof ours === 'number' || typeof theirs === 'bigint') {
        return ours === Number(theirs) && typeof theirs !== 'string';
    }
    if (typeof ours !== 'object' || typeof theirs !== 'object' || theirs === null) {
        return ours === theirs;
    }
    for (const type of [Array, Uint8Array]) {
        if (ours instanceof type !== theirs instanceof type) {
            return false;
        }
    }
    if (Array.isArray(ours) && ours.length !== theirs.length) {
        return false;
    }
    const keys = Object.keys({ ...ours, ...theirs });
    return keys.every((key) => agree(ours[key], theirs[key]));
}

const changes = new Map();
for (const change of JSON.parse(read('changed.json'))) {
    changes.set(JSON.stringify(change.expression), change.now);
}

function expected_result(record) {
    const transform = record.transforms?.out ?? record.transforms;
    const changed = changes.get(JSON.stringify(transform));
    if (changed !== undefined) {
        return changed;
    }
    return 'result' in record ? record.result : 'error';
}

function run_all(implementation) {
    const engine = new implementation({ timezone: 'America/Denver', debug: () => {} });
    const wrong = [];
    let count = 0;
    for (const line of read('cases.jsonl').trim().split('\n')) {
        const record = JSON.parse(line);
        const expected = expected_result(record);
        const input = from_record(record.input);
        const transforms = from_record(record.transforms);
        for (const data of [input, implementation.host_control(input)]) {
            count += 1;
            let result;
            let is_right;
            try {
                const options = { tetchy: record.tetchy === true };
                result = engine.apply(data, transforms, record.name, options);
                is_right = expected === 'varies' || agree(result, from_record(expected));
            } catch (error) {
                result = error;
                is_right = expected === 'error';
            }
            if (!is_right) {
                wrong.push({ transforms, expected, result });
            }
        }
    }
    assert.deepEqual(wrong.slice(0, 5), []);
    assert.ok(count > 1900, `there are only ${count}`);
}

test('the file for Node', () => run_all(DTL));
test('the file for browsers', () => run_all(inline));
