// Makes the JavaScript files in dist/. build.sh runs this after it has made the
// WebAssembly files.

import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const banner = '/* DTL, the Data Transformation Language. Copyright (c) 2013-2026 Jay Kuri. LGPL-2.1-or-later. */';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));

const common = {
    bundle: true,
    define: { DTL_VERSION: JSON.stringify(version) },
    banner: { js: banner },
    logLevel: 'warning',
    target: 'es2022',
};

// Node gets readable code, because its size does not matter.
await build({
    ...common,
    entryPoints: ['src/node.js'],
    outfile: 'dist/node.cjs',
    format: 'cjs',
    platform: 'node',
});
// For `import`. It uses the same file, so that a program that has both `import` and
// `require` in it still has only one DTL.
writeFileSync('dist/node.mjs', `${banner}\nimport DTL from './node.cjs';\nexport default DTL;\n`);

await build({
    ...common,
    entryPoints: ['src/browser.js'],
    outfile: 'dist/browser.js',
    format: 'esm',
    minify: true,
});

// Works as a script, which makes a global DTL, and with `require`. What esbuild makes is
// an object with everything that inline.js exports, and the footer takes DTL out of it.
await build({
    ...common,
    entryPoints: ['src/inline.js'],
    outfile: 'dist/inline.js',
    format: 'iife',
    globalName: 'DTL',
    footer: { js: "DTL = DTL.DTL; if (typeof module === 'object') { module.exports = DTL; }" },
    loader: { '.wasm': 'binary' },
    minify: true,
});
