// One call to apply(), and the functions of the user that DTL calls during it.

import { DTLError } from './errors.js';
import { write_message } from './message.js';
import { zone_offset } from './zones.js';

// Answers the questions of one run.
//
// WebAssembly cannot pass an exception on. So when a function of the user throws one, it
// is kept here, DTL is told to stop, and apply() throws it again.
export class Run {
    // `helpers` is the list of functions that helper numbers refer to, `options` is what
    // options.js made, and `host` is there if the input stays in JavaScript.
    constructor(instance, helpers, options, host) {
        this.instance = instance;
        this.helpers = helpers;
        this.options = options;
        this.host = host;
        this.has_exception = false;
        this.exception = undefined;
    }

    // Sends a request, and answers whatever DTL asks until there is a reply. A helper can
    // use DTL again, so there can be another run going on already, which continues later.
    request(message) {
        const previous = this.instance.answerer;
        this.instance.answerer = (question) => this.answer(question);
        let reply;
        try {
            reply = this.instance.request(message, this.options.bigint);
        } catch (problem) {
            // If a function of the user made DTL stop, its exception says why.
            throw this.has_exception ? this.take_exception() : problem;
        } finally {
            this.instance.answerer = previous;
        }
        if (this.has_exception) {
            throw this.take_exception();
        }
        if (reply.error) {
            throw reply.error;
        }
        return reply.result;
    }

    take_exception() {
        const exception = this.exception;
        this.has_exception = false;
        this.exception = undefined;
        return exception;
    }

    // Gives a message with the answer in a list, which is empty after an exception.
    answer([subject, ...details]) {
        if (!this.has_exception) {
            try {
                // This includes writing the message, because that can fail too: a helper
                // may give something that contains itself.
                return write_message([this.find_answer(subject, details)]);
            } catch (exception) {
                this.has_exception = true;
                this.exception = exception;
            }
        }
        // The run stops as soon as DTL gets this.
        return write_message([]);
    }

    find_answer(subject, details) {
        const { debug, warn, clock, random } = this.options;
        switch (subject) {
            case 'helper':
                return this.call_helper(...details);
            case 'zone':
                return zone_offset(...details);
            case 'read':
                return this.host.read(details[0]);
            case 'keys':
                return this.host.keys(details[0]);
            case 'debug':
                debug(...details);
                return undefined;
            case 'warn':
                warn(details[0]);
                return undefined;
            case 'clock':
                return clock();
            case 'random':
                return check_random(random(details[0]), details[0]);
            default:
                throw new DTLError('internal', `DTL asked for ${subject}`);
        }
    }

    call_helper(helper_number, call_number, ...args) {
        const { definition, names, wants_call } = this.helpers[helper_number];
        if (!wants_call) {
            return definition(...args);
        }
        const call = new Call(this, names[0], call_number);
        try {
            return definition(call, ...args);
        } finally {
            call.end();
        }
    }
}

function check_random(bytes, count) {
    if (!(bytes instanceof Uint8Array) || bytes.length !== count) {
        throw new TypeError(`random() must give a Uint8Array with ${count} bytes`);
    }
    return bytes;
}

// One use of a helper that has `wants_call`. It ends when the helper returns.
class Call {
    #run;
    #name;
    #number;

    constructor(run, name, number) {
        this.#run = run;
        this.#name = name;
        this.#number = number;
    }

    // What the `context` option was given for this run.
    get context() {
        return this.#run?.options.context;
    }

    // Runs a transform that was given to the helper, as map() does. It is the text of an
    // expression, or the name of another transform.
    transform(input, transform) {
        if (!this.#run) {
            throw new Error(`this call of ${this.#name}() is over`);
        }
        return this.#run.request(['transform', this.#number, input, transform]);
    }

    end() {
        this.#run = undefined;
    }
}
