// The running WebAssembly program, and how to talk to it.

import { DTLError } from './errors.js';
import { read_message, write_message } from './message.js';
import { make_wasi } from './wasi.js';

// The length of a message comes before it, in this many bytes. See core/src/block.rs.
const HEADER = 4;

let wasm_module;
let current;

// Node and browsers get the program in different ways, so node.js, browser.js and
// inline.js each do that, and then call this.
export function set_wasm_module(new_module) {
    wasm_module = new_module;
}

// Gives the program, and starts it if needed. After something went badly wrong this is a
// new one, which has none of the engines and other things that the old one had. So
// whoever keeps a handle must also keep the instance that it belongs to.
export function get_instance() {
    if (!current || current.is_broken) {
        current = new Instance(wasm_module);
    }
    return current;
}

class Instance {
    constructor(wasm_module) {
        // True after an exception that the program did not expect. It cannot clean up
        // after one, so it must not be used again.
        this.is_broken = false;
        // Gets the questions of the program, and gives a message with the answer: a list
        // with one value, or an empty list if there was an exception. Each run sets its
        // own; see run.js.
        this.answerer = undefined;

        const wasi_function = make_wasi(() => this.exports.memory);
        const imports = { dtl: { answer: (start, length) => this.answer(start, length) } };
        for (const { module, name } of WebAssembly.Module.imports(wasm_module)) {
            if (module !== 'dtl') {
                imports[module] ??= {};
                imports[module][name] = wasi_function(name);
            }
        }
        this.exports = new WebAssembly.Instance(wasm_module, imports).exports;
        this.exports._initialize();
    }

    // Asks the program to do something. core/src/requests.rs has all the requests.
    //
    // Gives { result } or { error }. An exception from a function that DTL called is not
    // in there; the caller knows about it from its answerer.
    request(message, bigint) {
        return this.request_written(write_message(message), bigint);
    }

    // The same, with a message that is already written.
    request_written(bytes, bigint) {
        let reply;
        try {
            const start = this.exports.allocate(bytes.length);
            this.memory().set(bytes, start);
            reply = this.exports.request(start, bytes.length);
            this.exports.release(start, bytes.length);
        } catch (problem) {
            this.is_broken = true;
            const error = new DTLError('internal', `DTL stopped: ${problem.message}`);
            error.cause = problem;
            throw error;
        }

        const [is_result, ...content] = this.take_block(reply, bigint);
        if (is_result) {
            return { result: content[0] };
        }
        const [code, explanation] = content;
        return { error: new DTLError(code, explanation) };
    }

    // The program calls this with a question, and gets a block with the answer.
    answer(start, length) {
        const question = read_message(this.memory().subarray(start, start + length), false);
        const answer = this.answerer(question);
        if (this.is_broken) {
            // The function that was called used DTL too, and broke it. The program that
            // waits for this answer is the same one, and has to end as well.
            throw new Error('it is no longer usable');
        }
        return this.give_block(answer);
    }

    give_block(message) {
        const start = this.exports.allocate(HEADER + message.length);
        const memory = this.memory();
        new DataView(memory.buffer).setUint32(start, message.length, true);
        memory.set(message, start + HEADER);
        return start;
    }

    take_block(start, bigint) {
        const memory = this.memory();
        const length = new DataView(memory.buffer).getUint32(start, true);
        const message = memory.subarray(start + HEADER, start + HEADER + length);
        const value = read_message(message, bigint);
        this.exports.release(start, HEADER + length);
        return value;
    }

    // This has to be asked for every time, because the memory moves when it grows.
    memory() {
        return new Uint8Array(this.exports.memory.buffer);
    }
}
