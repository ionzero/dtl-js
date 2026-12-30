// The few things that the WebAssembly program asks of an operating system.
//
// Rust's standard library expects one, by an interface called WASI. There is none in a
// browser, and DTL needs little from it: the time, random bytes, and that every question
// about files is answered with "no". https://wasi.dev describes these functions.

const SUCCESS = 0;
const NOT_A_FILE = 8;
const REAL_TIME = 0;

// `memory()` gives the memory of the program, which can move when it grows.
export function make_wasi(memory) {
    function view() {
        return new DataView(memory().buffer);
    }

    const functions = {
        // There are no environment variables.
        environ_sizes_get(count, size) {
            view().setUint32(count, 0, true);
            view().setUint32(size, 0, true);
            return SUCCESS;
        },
        environ_get() {
            return SUCCESS;
        },

        // Gives nanoseconds. Any clock but the real time is for measuring.
        clock_time_get(clock, precision, result) {
            const milliseconds = clock === REAL_TIME ? Date.now() : performance.now();
            const nanoseconds = BigInt(Math.round(milliseconds * 1e6));
            view().setBigUint64(result, nanoseconds, true);
            return SUCCESS;
        },

        random_get(start, length) {
            // Browsers give at most this many at a time.
            const most = 65536;
            const buffer = new Uint8Array(memory().buffer, start, length);
            for (let done = 0; done < length; done += most) {
                crypto.getRandomValues(buffer.subarray(done, done + most));
            }
            return SUCCESS;
        },

        proc_exit(code) {
            throw new Error(`DTL ended with code ${code}`);
        },
    };

    return function get_function(name) {
        return functions[name] ?? (() => NOT_A_FILE);
    };
}
