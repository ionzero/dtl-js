// The package in browsers. The program is in a file next to this one.
//
// "await" outside a function makes the browser finish this file before anything that
// imports it. So the page can use DTL right away, without waiting for it itself.

import { DTL } from './dtl.js';
import { set_wasm_module } from './instance.js';

async function load(address) {
    const response = await fetch(address);
    if (!response.ok) {
        throw new Error(`DTL could not get ${address}: ${response.status}`);
    }
    if (response.headers.get('Content-Type') === 'application/wasm') {
        // This compiles the program while it is still arriving.
        return WebAssembly.compileStreaming(response);
    }
    // Some servers do not know this kind of file, and browsers insist on it.
    return WebAssembly.compile(await response.arrayBuffer());
}

// Bundlers look for exactly this expression, and then copy the file for the page.
set_wasm_module(await load(new URL('./dtl.wasm', import.meta.url)));

export default DTL;
