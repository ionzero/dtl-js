// Time zones, from what every browser and Node already know about them.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// Dates are formatted with years that count from 1, in either direction. DTL does not
// need to know what a clock said that long ago, so earlier times use this one's zone.
const FIRST_TIME = Date.parse('0001-01-01T00:00:00Z') + DAY;
const LAST_TIME = 8.64e15 - DAY;

// Making a formatter takes much longer than using one.
const formatters = new Map();

function get_formatter(zone) {
    let formatter = formatters.get(zone);
    if (formatter === undefined) {
        formatter = make_formatter(zone);
        formatters.set(zone, formatter);
    }
    return formatter;
}

// Gives null for a zone that does not exist.
function make_formatter(zone) {
    // Node also accepts an offset such as "+01:00" here, which is not a name of a zone.
    if (/^[+-]/.test(zone)) {
        return null;
    }
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: zone,
            hourCycle: 'h23',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric',
        });
    } catch {
        return null;
    }
}

// How many minutes ahead of UTC a zone is at a time, in milliseconds since 1970. Gives
// undefined for a zone that does not exist.
//
// There is no function for this. But there is one that says what the clocks in a zone
// show, and the difference between that and the clocks in UTC is the answer.
export function zone_offset(zone, time) {
    const formatter = get_formatter(zone);
    if (formatter === null) {
        return undefined;
    }
    const usable_time = Math.min(Math.max(time, FIRST_TIME), LAST_TIME);
    const shown = {};
    for (const { type, value } of formatter.formatToParts(usable_time)) {
        shown[type] = Number(value);
    }
    const clock = new Date(0);
    clock.setUTCFullYear(shown.year, shown.month - 1, shown.day);
    clock.setUTCHours(shown.hour, shown.minute, shown.second);
    // The clock has no milliseconds, so the time to compare it with has none either.
    const whole_seconds = Math.floor(usable_time / 1000) * 1000;
    return Math.round((clock.getTime() - whole_seconds) / MINUTE);
}

// The zone of this machine or browser.
export function local_zone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
