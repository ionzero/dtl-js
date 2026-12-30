// The package in one file, with the program in it as text. It is larger, but works in a
// <script> element and with older bundlers, and makes the page wait for nothing else.

import program from '../dist/dtl.wasm';
import { DTL } from './dtl.js';
import { set_wasm_module } from './instance.js';

// bundle.mjs makes `program` a Uint8Array.
set_wasm_module(new WebAssembly.Module(program));

export { DTL };
