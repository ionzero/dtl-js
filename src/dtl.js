// The public interface. types/index.d.ts describes all of it for users.

import { DTLError } from './errors.js';
import { read_helpers } from './helpers.js';
import { HostControl } from './host-control.js';
import { get_instance } from './instance.js';
import { add_options, core_options } from './options.js';
import { cleaner, Prepared } from './prepared.js';
import { Run } from './run.js';
import { version } from './version.js';
import { local_zone } from './zones.js';

const DEFAULT_OPTIONS = {
    debug: (label, value) => console.log(label, value),
    warn: (advice) => console.warn(`DTL: ${advice}`),
};

export class DTL {
    #options;
    // The same, as WebAssembly gets them. Most calls have no options of their own, and
    // use these.
    #settings;
    // The time zone that every run has, unless it has its own.
    #timezone;
    // Every function of the user that is a helper. DTL refers to one by its place here.
    #helpers = [];
    #instance;
    #engine;

    constructor(options) {
        const { timezone, ...others } = add_options(DEFAULT_OPTIONS, options);
        this.#timezone = timezone ?? local_zone();
        this.#options = others;
        this.#settings = core_options(this.#options);
        // This finds a mistake in the time zone now, and not at the first run.
        this.#get_engine();
    }

    apply(input, transforms, name, options) {
        return this.#run(input, transforms, name, options, false);
    }

    apply_json(input, transforms, name, options) {
        return this.#run(input, transforms, name, options, true);
    }

    add_helpers(definitions) {
        // The engine has to exist before this, or it would get the new ones twice.
        this.#get_engine();
        for (const helper of read_helpers(definitions)) {
            this.#add_to_engine(helper, this.#helpers.length);
            this.#helpers.push(helper);
        }
    }

    // From DTL 6. The option `debug` does the same.
    set_debug_function(debug) {
        this.#options = add_options(this.#options, { debug });
    }

    validate(transform) {
        const engine = this.#get_engine();
        const report = this.#request(['validate', engine, transform]);
        return {
            errors: report.errors.map(flatten_finding),
            warnings: report.warnings.map(flatten_finding),
            helpers: report.helpers,
        };
    }

    #run(input, transforms, name, given_options, as_json) {
        let options = this.#options;
        let settings = this.#settings;
        if (given_options !== undefined) {
            options = add_options(options, given_options);
            settings = core_options(options);
        }
        if (as_json) {
            settings = { ...settings, as_json };
        }
        const engine = this.#get_engine();
        const host = input instanceof HostControl ? input : undefined;
        if (host) {
            settings = { ...settings, stays_in_javascript: true };
            input = undefined;
        }
        const run = new Run(this.#instance, this.#helpers, options, host);
        return run.request(['apply', engine, input, transforms, name, settings]);
    }

    // Gives the handle of the engine that WebAssembly has for this object. If that had to
    // start again, this makes a new engine with the same helpers.
    #get_engine() {
        const instance = get_instance();
        if (this.#instance !== instance) {
            this.#instance = instance;
            this.#engine = this.#request(['new_engine']);
            cleaner.register(this, { instance, request: 'free_engine', handle: this.#engine });
            this.#helpers.forEach((helper, place) => this.#add_to_engine(helper, place));
            this.#request(['set_timezone', this.#engine, this.#timezone]);
        }
        return this.#engine;
    }

    #add_to_engine({ names, types }, place) {
        for (const name of names) {
            for (const type of types) {
                const is_known = this.#request(['add_helper', this.#engine, name, type, place]);
                if (!is_known) {
                    throw new TypeError(`the helper ${name} has a function for ${type}, which is not a type`);
                }
            }
        }
    }

    // For requests that are not a run. DTL can still ask for a time zone.
    #request(message) {
        const run = new Run(this.#instance, this.#helpers, this.#options);
        return run.request(message);
    }
}

// `problem` is an object if DTL knows where in the expression it is, and text if not.
function flatten_finding({ path, expression, problem }) {
    if (typeof problem === 'string') {
        return { path, expression, message: problem };
    }
    const { message, line, column } = problem;
    return { path, expression, message, line, column };
}

// Most programs need only one, which these functions on DTL itself use.
let shared;

function get_shared() {
    shared ??= new DTL();
    return shared;
}

DTL.apply = (...args) => get_shared().apply(...args);
DTL.apply_json = (...args) => get_shared().apply_json(...args);
DTL.add_helpers = (definitions) => get_shared().add_helpers(definitions);
DTL.set_debug_function = (debug) => get_shared().set_debug_function(debug);
DTL.validate = (transform) => get_shared().validate(transform);

DTL.prepare = (data) => new Prepared(data);
DTL.host_control = (data) => new HostControl(data);
DTL.Error = DTLError;
DTL.version = version;
Object.defineProperty(DTL, 'core_version', {
    enumerable: true,
    get: () => get_instance().request(['core_version']).result,
});

// The name that this had before DTL 4.1.
DTL.apply_transform = DTL.apply;
DTL.prototype.apply_transform = DTL.prototype.apply;
