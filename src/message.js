// The format of messages between JavaScript and WebAssembly, which can hold any DTL
// value. core/src/message.rs describes it, and does the same for Rust. The two must
// always change together.

import { DTLError } from './errors.js';

// The first byte of a value says what type it has.
const UNDEFINED = 0;
const NULL = 1;
const FALSE = 2;
const TRUE = 3;
const INTEGER = 4;
const FLOAT = 5;
const LONG_NUMBER = 6;
const TEXT = 7;
const BYTES = 8;
const ARRAY = 9;
const OBJECT = 10;
const PREPARED = 11;

// Text shorter than this is copied one character at a time. For longer text it is
// faster to call the browser's own functions.
const SHORT_TEXT = 32;

// ---- Writing ----

// DTL accepts this many levels of data. Data that contains itself has more.
const MAX_DEPTH = 500;

// A character takes at most three bytes of UTF-8 for each unit of length that
// JavaScript counts. (Emoji take four, but have a length of two.)
const MAX_BYTES_PER_UNIT = 3;

const encoder = new TextEncoder();

// An object with a method of this name stands for a value that WebAssembly already has.
// The method gives the handle of that value. See prepared.js.
export const GET_HANDLE = Symbol('get handle');

// Writes one value as a message.
export function write_message(value) {
    const writer = new Writer();
    writer.value(value, 0);
    return writer.bytes.subarray(0, writer.length);
}

class Writer {
    constructor() {
        this.length = 0;
        this.set_bytes(new Uint8Array(256));
        // The place of every key that this message has had so far.
        this.keys = new Map();
    }

    set_bytes(bytes) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer);
    }

    // Makes sure that there is room for more bytes.
    reserve(count) {
        const needed = this.length + count;
        if (needed > this.bytes.length) {
            const larger = new Uint8Array(Math.max(needed, this.bytes.length * 2));
            larger.set(this.bytes);
            this.set_bytes(larger);
        }
    }

    // Writes any value. What it does with each type is what JSON.stringify() does,
    // except that undefined, bytes and BigInt are kept.
    value(value, depth) {
        switch (typeof value) {
            case 'string':
                this.type(TEXT);
                this.text(value);
                break;
            case 'number':
                this.number(value);
                break;
            case 'boolean':
                this.type(value ? TRUE : FALSE);
                break;
            case 'bigint':
                this.type(LONG_NUMBER);
                this.text(value.toString());
                break;
            case 'object':
                this.object_or_null(value, depth);
                break;
            default:
                // Functions and symbols are not data, so there is nothing here.
                this.type(UNDEFINED);
        }
    }

    object_or_null(value, depth) {
        if (value === null) {
            this.type(NULL);
        } else if (depth > MAX_DEPTH) {
            throw new DTLError('too_deep', `data is nested more than ${MAX_DEPTH} levels deep`);
        } else if (Array.isArray(value)) {
            this.type(ARRAY);
            this.size(value.length);
            for (let i = 0; i < value.length; i++) {
                this.value(value[i], depth + 1);
            }
        } else if (value instanceof Uint8Array) {
            // This includes Buffer, and must come before toJSON(), which Buffer has.
            this.type(BYTES);
            this.raw(value);
        } else if (value instanceof ArrayBuffer) {
            this.type(BYTES);
            this.raw(new Uint8Array(value));
        } else if (typeof value.toJSON === 'function') {
            // Such as a Date, which becomes text.
            this.value(value.toJSON(), depth + 1);
        } else if (typeof value[GET_HANDLE] === 'function') {
            this.type(PREPARED);
            this.size(value[GET_HANDLE]());
        } else {
            const keys = Object.keys(value);
            this.type(OBJECT);
            this.size(keys.length);
            for (const key of keys) {
                this.key(key);
                this.value(value[key], depth + 1);
            }
        }
    }

    number(number) {
        // "| 0" makes a whole number of 32 bits, so only such a number stays the same.
        if ((number | 0) === number) {
            this.type(INTEGER);
            this.reserve(4);
            this.view.setInt32(this.length, number, true);
            this.length += 4;
        } else {
            this.type(FLOAT);
            this.reserve(8);
            this.view.setFloat64(this.length, number, true);
            this.length += 8;
        }
    }

    key(key) {
        const place = this.keys.get(key);
        if (place !== undefined) {
            this.size(place);
            return;
        }
        this.size(this.keys.size);
        this.text(key);
        this.keys.set(key, this.keys.size);
    }

    text(text) {
        this.reserve(4 + text.length * MAX_BYTES_PER_UNIT);
        const start = this.length + 4;
        let written = text.length < SHORT_TEXT ? this.short_ascii(text, start) : -1;
        if (written < 0) {
            written = encoder.encodeInto(text, this.bytes.subarray(start)).written;
        }
        // The size comes before the text, but is only known now.
        this.size(written);
        this.length += written;
    }

    // Writes text that has only ASCII, where each character is one byte. Gives -1 if it
    // has anything else.
    short_ascii(text, start) {
        for (let i = 0; i < text.length; i++) {
            const code = text.charCodeAt(i);
            if (code > 127) {
                return -1;
            }
            this.bytes[start + i] = code;
        }
        return text.length;
    }

    raw(bytes) {
        this.size(bytes.length);
        this.reserve(bytes.length);
        this.bytes.set(bytes, this.length);
        this.length += bytes.length;
    }

    size(size) {
        this.reserve(4);
        this.view.setUint32(this.length, size, true);
        this.length += 4;
    }

    type(type) {
        this.reserve(1);
        this.bytes[this.length++] = type;
    }
}

// ---- Reading ----

const decoder = new TextDecoder();

// Reads a message. With `bigint`, whole numbers that a JavaScript number cannot hold
// exactly become BigInt.
export function read_message(bytes, bigint) {
    return new Reader(bytes, bigint).value();
}

class Reader {
    constructor(bytes, bigint) {
        this.bytes = bytes;
        this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        this.position = 0;
        this.bigint = bigint;
        // The keys that this message has had so far.
        this.keys = [];
    }

    value() {
        const type = this.bytes[this.position++];
        switch (type) {
            case UNDEFINED:
                return undefined;
            case NULL:
                return null;
            case FALSE:
                return false;
            case TRUE:
                return true;
            case INTEGER:
                this.position += 4;
                return this.view.getInt32(this.position - 4, true);
            case FLOAT:
                this.position += 8;
                return this.view.getFloat64(this.position - 8, true);
            case LONG_NUMBER: {
                const digits = this.text();
                return this.bigint ? BigInt(digits) : Number(digits);
            }
            case TEXT:
                return this.text();
            case BYTES:
                // A copy, because these bytes are in the memory of WebAssembly.
                return this.raw(this.size()).slice();
            case ARRAY:
                return this.array();
            case OBJECT:
                return this.object();
            default:
                throw new DTLError('internal', `${type} is not a type of value`);
        }
    }

    array() {
        const length = this.size();
        const items = new Array(length);
        for (let i = 0; i < length; i++) {
            items[i] = this.value();
        }
        return items;
    }

    object() {
        const length = this.size();
        const fields = {};
        for (let i = 0; i < length; i++) {
            const key = this.key();
            const value = this.value();
            if (key === '__proto__') {
                // To assign this would change what the object is, and not add a field.
                const field = { value, writable: true, enumerable: true, configurable: true };
                Object.defineProperty(fields, key, field);
            } else {
                fields[key] = value;
            }
        }
        return fields;
    }

    key() {
        const place = this.size();
        if (place === this.keys.length) {
            this.keys.push(this.text());
        }
        return this.keys[place];
    }

    text() {
        const bytes = this.raw(this.size());
        if (bytes.length < SHORT_TEXT) {
            let text = '';
            for (let i = 0; i < bytes.length; i++) {
                if (bytes[i] > 127) {
                    return decoder.decode(bytes);
                }
                text += String.fromCharCode(bytes[i]);
            }
            return text;
        }
        return decoder.decode(bytes);
    }

    raw(length) {
        this.position += length;
        return this.bytes.subarray(this.position - length, this.position);
    }

    size() {
        this.position += 4;
        return this.view.getUint32(this.position - 4, true);
    }
}
