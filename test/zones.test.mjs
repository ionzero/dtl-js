// The answers in conformance/zones.json came from Python.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import DTL from 'dtl-js';

const known = JSON.parse(readFileSync(new URL('conformance/zones.json', import.meta.url), 'utf8'));

test('time zones agree with Python', () => {
    const transform = {
        offset: '(: tz_offset($zone $time) :)',
        local: "(: strftime('%Y-%m-%d %H:%M:%S' $time tz_offset($zone $time)) :)",
    };
    const prepared = DTL.prepare({ out: transform });
    const wrong = [];
    for (const [zone, time, offset, local] of known) {
        const result = DTL.apply({ zone, time }, prepared);
        if (result.offset !== offset || result.local !== local) {
            wrong.push({ zone, time, offset, local, result });
        }
    }
    assert.deepEqual(wrong, []);
});

test('zones that do not exist, and times that are far away', () => {
    const offset = (zone, time) => DTL.apply({ zone, time }, '(: tz_offset($zone $time) :)');
    for (const zone of ['Mars/Base', '', '+01:00', 5, undefined]) {
        assert.equal(offset(zone, 0), undefined);
    }
    assert.equal(offset('UTC', 0), 0);
    assert.equal(offset('Asia/Tokyo', 8.64e15), 540);
    assert.equal(offset('Asia/Tokyo', -8.64e15), offset('Asia/Tokyo', -6e13));
});

test('the zone is that of the machine, unless there is another', () => {
    const clock = "(: strftime('%H:%M' 0) :)";
    const minutes = -new Date(0).getTimezoneOffset();
    const expected = new Date(minutes * 60_000).toISOString().slice(11, 16);
    assert.equal(DTL.apply(1, clock), expected);
});
