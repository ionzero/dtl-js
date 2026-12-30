// The package in Node. The program is in a file next to this one.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DTL } from './dtl.js';
import { set_wasm_module } from './instance.js';

// bundle.mjs makes this a CommonJS file, where __dirname is the folder that it is in.
const program = readFileSync(join(__dirname, 'dtl-fast.wasm'));
set_wasm_module(new WebAssembly.Module(program));

module.exports = DTL;
