// Values that are given to WebAssembly once, and used many times.

import { get_instance } from './instance.js';
import { GET_HANDLE, write_message } from './message.js';

// Frees what WebAssembly keeps, when the garbage collector removes the object for it.
// `request` is the name of the request that frees this kind of thing.
export const cleaner = new FinalizationRegistry(({ instance, request, handle }) => {
    if (!instance.is_broken) {
        instance.request([request, handle]);
    }
});

export class Prepared {
    #message;
    #instance;
    #handle;

    constructor(data) {
        // This is a copy of the data, so changes to it after this do not matter.
        this.#message = write_message(['prepare', data]).slice();
        this[GET_HANDLE]();
    }

    // Gives the handle of the value. If WebAssembly had to start again, this gives the
    // value to it again too.
    [GET_HANDLE]() {
        const instance = get_instance();
        if (this.#instance !== instance) {
            const { result } = instance.request_written(this.#message);
            this.#instance = instance;
            this.#handle = result;
            cleaner.register(this, { instance, request: 'free_prepared', handle: result });
        }
        return this.#handle;
    }
}
