// The options that new DTL() and apply() take.

function check_flag(name, value) {
    if (typeof value !== 'boolean') {
        throw new TypeError(`the option ${name} must be true or false`);
    }
}

function check_function(name, value) {
    if (typeof value !== 'function') {
        throw new TypeError(`the option ${name} must be a function`);
    }
}

function check_text(name, value) {
    if (typeof value !== 'string') {
        throw new TypeError(`the option ${name} must be text`);
    }
}

// Zero has no sensible meaning for a limit, so null is what turns one off.
function check_limit(name, value) {
    if (value !== null && !(value > 0)) {
        throw new TypeError(`the option ${name} must be more than 0, or null for no limit`);
    }
}

function check_count(name, value) {
    if (!(value >= 0)) {
        throw new TypeError(`the option ${name} must be a number`);
    }
}

// types/index.d.ts explains each of these.
const CHECKS = {
    timezone: check_text,
    tetchy: check_flag,
    time_limit_ms: check_limit,
    regex_time_limit_ms: check_limit,
    max_value_size: check_limit,
    max_total_size: check_limit,
    depth: check_count,
    host_cache_size: check_count,
    bigint: check_flag,
    context: () => {},
    debug: check_function,
    warn: check_function,
    clock: check_function,
    random: check_function,
};

// Options of DTL 6 that are gone, and what to do about it.
const REMOVED = {
    return_bignumbers: 'use bigint: true, or apply_json(), which keeps every digit',
    use_bignumber: 'numbers are always exact now',
    preserve_bytes: 'results are always a copy now',
    use_expression_caching: 'expressions are always remembered now',
    expression_parser: 'there is no replacement',
    keyfilter: 'change the data or the transform first',
    transform_extractor: 'change the transforms to use (: and :)',
    transform_quoter: 'change the transforms to use (: and :)',
};

// These are only used by JavaScript, and WebAssembly does not get them.
const ONLY_HERE = ['bigint', 'context', 'debug', 'warn', 'clock', 'random'];

// Checks options, and puts them on top of others. An option that is undefined is the same
// as one that is not there.
export function add_options(base, options) {
    // apply() in DTL 6 could have the depth here.
    if (typeof options === 'number') {
        options = { depth: options };
    }
    const result = { ...base };
    for (const [name, value] of Object.entries(options ?? {})) {
        if (value === undefined) {
            continue;
        }
        if (Object.hasOwn(REMOVED, name)) {
            throw new TypeError(`DTL 7 has no option ${name}: ${REMOVED[name]}`);
        }
        if (!Object.hasOwn(CHECKS, name)) {
            throw new TypeError(`there is no option ${name}`);
        }
        CHECKS[name](name, value);
        result[name] = value;
    }
    return result;
}

// Makes the options that WebAssembly gets.
export function core_options(options) {
    const result = {};
    for (const [name, value] of Object.entries(options)) {
        if (!ONLY_HERE.includes(name)) {
            // A limit below 1 would become 0, which is not what a very low limit means.
            result[name] = typeof value === 'number' ? Math.ceil(value) : value;
        }
    }
    result.has_clock = options.clock !== undefined;
    result.has_random = options.random !== undefined;
    return result;
}
