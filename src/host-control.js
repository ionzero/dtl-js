// Input that stays in JavaScript, and of which DTL only reads what it uses.

// A list or object with at most this much in it, and no others inside, is copied whole.
// That is faster than to be asked for each field.
const MAX_RECORD = 32;

export class HostControl {
    #data;

    constructor(data) {
        this.#data = data;
    }

    // Says what there is at a path, which is a list of keys and positions.
    // InPlace in core/src/host.rs reads these answers.
    read(path) {
        const data = this.#find(path);
        if (!is_container(data) || is_record(data)) {
            return ['value', data];
        }
        if (Array.isArray(data)) {
            return ['array', data.length];
        }
        return ['object'];
    }

    keys(path) {
        return Object.keys(this.#find(path));
    }

    #find(path) {
        let data = this.#data;
        for (const step of path) {
            const is_right_kind = Array.isArray(data) === (typeof step === 'number');
            if (!is_container(data) || !is_right_kind || !Object.hasOwn(data, step)) {
                return undefined;
            }
            data = data[step];
        }
        return data;
    }
}

// Whether message.js would write this as a list or an object.
function is_container(data) {
    return (
        typeof data === 'object' &&
        data !== null &&
        !(data instanceof Uint8Array) &&
        !(data instanceof ArrayBuffer) &&
        typeof data.toJSON !== 'function'
    );
}

function is_record(data) {
    // Only for plain data. Anything else, such as a Proxy that gets rows from a server,
    // may do a lot of work for each field, and is only asked for those that are used.
    const prototype = Object.getPrototypeOf(data);
    if (prototype !== Object.prototype && prototype !== Array.prototype) {
        return false;
    }
    // Object.keys() takes long for a long list, so this does not wait for it.
    if (Array.isArray(data) && data.length > MAX_RECORD) {
        return false;
    }
    const keys = Object.keys(data);
    if (keys.length > MAX_RECORD) {
        return false;
    }
    for (const key of keys) {
        const property = Object.getOwnPropertyDescriptor(data, key);
        if (property === undefined || property.get || typeof property.value === 'object') {
            return false;
        }
    }
    return true;
}
