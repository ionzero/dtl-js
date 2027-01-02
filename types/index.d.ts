// DTL, the Data Transformation Language. https://getdtl.org describes the language.

/** The types that a helper can be for. `*` is any other. */
type HelperType =
    | 'undefined'
    | 'boolean'
    | 'number'
    | 'string'
    | 'bytes'
    | 'array'
    | 'object'
    | 'regex'
    | '*';

declare class DTL {
    /** Makes a DTL with its own helpers and options. */
    constructor(options?: DTL.Options);

    /**
     * Transforms data. The input never changes, and the result is always a copy.
     *
     * Numbers, text, booleans, null, undefined, BigInt, Uint8Array, lists and objects are
     * data. Anything else becomes what JSON.stringify() makes of it, such as text for a
     * Date.
     *
     * @param transforms one transform, or an object with named transforms
     * @param name the transform to start with. It is `out` if this is missing.
     * @throws {DTL.Error} for a malformed expression, a limit, or an unknown helper.
     *   Missing data is not an error, and gives undefined.
     */
    apply(input: unknown, transforms: unknown, name?: string | null, options?: DTL.Options): any;

    /**
     * The same, but gives the result as JSON text, in which numbers have every digit. It
     * is undefined if the result is.
     */
    apply_json(
        input: unknown,
        transforms: unknown,
        name?: string | null,
        options?: DTL.Options,
    ): string | undefined;

    /** Another name of apply(), from before DTL 4.1. */
    apply_transform: DTL['apply'];

    /** Adds helpers, or replaces those that exist. */
    add_helpers(helpers: Record<string, DTL.Helper>): void;

    /** Sets the option `debug` for all later runs. */
    set_debug_function(debug: DTL.Options['debug']): void;

    /** Finds the mistakes in transforms without using them. */
    validate(transforms: unknown): DTL.Report;

    // These use one DTL that the whole program shares.

    static apply: DTL['apply'];
    static apply_json: DTL['apply_json'];
    static apply_transform: DTL['apply'];
    static add_helpers: DTL['add_helpers'];
    static set_debug_function: DTL['set_debug_function'];
    static validate: DTL['validate'];

    /**
     * Converts data once, for use as input, transforms or part of them any number of
     * times. Later changes to the data do not matter.
     */
    static prepare(data: unknown): DTL.Prepared;

    /**
     * Leaves the input where it is, so that only what a transform uses is copied. The
     * data can have getters or be a Proxy, to make each part when it is needed.
     */
    static host_control(data: unknown): DTL.HostControl;

    /** The version of this package. */
    static readonly version: string;

    /** The version of the DTL core that is in this package. */
    static readonly core_version: string;

    static readonly Error: typeof DTL.DTLError;
}

declare namespace DTL {
    /** What `new DTL()` takes for all runs, and `apply()` for one. */
    interface Options {
        /** The time zone for dates, such as "Europe/Amsterdam". That of the machine if missing. */
        timezone?: string;
        /** Makes DTL throw where it would give undefined. */
        tetchy?: boolean;
        /** The longest that a run can take. No limit if missing. */
        time_limit_ms?: number | null;
        /** The longest that one regex match can take. 100 if missing, null for no limit. */
        regex_time_limit_ms?: number | null;
        /** The most bytes one value can have. 50 million if missing, null for no limit. */
        max_value_size?: number | null;
        /** The most bytes that a run can make. 250 million if missing, null for no limit. */
        max_total_size?: number | null;
        /** How deep transforms can use each other. 50 if missing. */
        depth?: number;
        /** How many bytes of host_control() data a run keeps, to not ask for them again. */
        host_cache_size?: number;
        /** Gives whole numbers as BigInt if a number cannot hold them exactly. */
        bigint?: boolean;
        /** Anything that helpers with `wants_call` need. */
        context?: unknown;
        /** Gets what the helper debug() is given. console.log() if missing. */
        debug?: (label: string, value: any) => void;
        /**
         * Gets advice about transform issues identified by dtl-core. 
         * Each piece comes once. console.warn() if missing.
         */
        warn?: (advice: string) => void;
        /** Gives the time that now() uses, in milliseconds since 1970. */
        clock?: () => number;
        /** Gives as many random bytes as it is asked for. */
        random?: (count: number) => Uint8Array;
    }

    /** A helper: a function for any arguments, or one for each type of first argument. */
    type Helper = HelperFunction | PlainHelper | CallHelper;

    /** The result is data, as for the input of apply(). */
    type HelperFunction = (...args: any[]) => unknown;

    interface HelperDetails {
        /** Documentation, which DTL does not use. */
        meta?: unknown;
        /** Other names for the same helper. */
        aliases?: string[];
    }

    interface PlainHelper extends HelperDetails, FunctionsByType<HelperFunction> {
        wants_call?: false;
    }

    interface CallHelper
        extends HelperDetails, FunctionsByType<(call: Call, ...args: any[]) => unknown> {
        /** Gives the functions a Call before the other arguments. */
        wants_call: true;
    }

    /** The name of a property can also be a list of types, such as "array,object". */
    type FunctionsByType<F> = { [types in HelperType | `${HelperType},${string}`]?: F };

    /** One use of a helper. It ends when the helper returns. */
    interface Call {
        /** The option `context` of this run. */
        readonly context: any;
        /** Runs a transform that was given to the helper, as map() does. */
        transform(input: unknown, transform: unknown): any;
    }

    interface Report {
        /** What would make apply() throw. */
        errors: Finding[];
        /** What may be a mistake, such as a helper that is unknown now. */
        warnings: Finding[];
        /** The names of all the helpers that are used. */
        helpers: string[];
    }

    interface Finding {
        /** Where the expression is, such as `$.out.lines[2]`. */
        path: string;
        expression: string;
        message: string;
        /** Where in the expression it is, from 1. */
        line?: number;
        column?: number;
    }

    /** What went wrong. */
    type ErrorCode =
        | 'parse'
        | 'regex'
        | 'regex_failed'
        | 'regex_time_limit'
        | 'time_limit'
        | 'too_deep'
        | 'too_large'
        | 'unknown_helper'
        | 'timezone'
        | 'tetchy'
        | 'internal';

    /** Available as DTL.Error. An exception from a helper is not one of these. */
    class DTLError extends globalThis.Error {
        readonly code: ErrorCode;
    }

    interface Prepared {
        readonly __prepared: never;
    }

    interface HostControl {
        readonly __host_control: never;
    }
}

export = DTL;
