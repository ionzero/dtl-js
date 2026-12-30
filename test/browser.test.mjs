// Opens a page in Chrome that uses the package in both ways that browsers can. It is
// left out if there is no Chrome. CHROME can say where one is.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const PLACES = [
    process.env.CHROME,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];
const chrome = PLACES.find((place) => place && existsSync(place));

const PAGE = `<!doctype html>
<script src="/dist/inline.js"></script>
<script type="module">
    function use(implementation) {
        const engine = new implementation({ timezone: 'America/Denver' });
        engine.add_helpers({ twice: (number) => number * 2 });
        return engine.apply({ n: 2 }, "(: [twice($n) strftime('%H' 0) ('x1' =~ /\\\\d/)] :)");
    }
    const results = {};
    try {
        results.script = use(window.DTL);
        const { default: DTL } = await import('/dist/browser.js');
        results.module = use(DTL);
        results.are_apart = DTL !== window.DTL;
    } catch (error) {
        results.error = String(error.stack);
    }
    await fetch('/results', { method: 'POST', body: JSON.stringify(results) });
</script>`;

const TYPES = { js: 'text/javascript', wasm: 'application/wasm' };

// Serves the page and dist/, and gives what the page sends back.
function serve(wasm_type) {
    let give_results;
    const results = new Promise((resolve) => (give_results = resolve));
    const server = createServer((request, response) => {
        if (request.url === '/results') {
            let body = '';
            request.on('data', (part) => (body += part));
            request.on('end', () => {
                response.end();
                give_results(JSON.parse(body));
            });
        } else if (request.url.startsWith('/dist/')) {
            const extension = request.url.split('.').pop();
            const type = extension === 'wasm' ? wasm_type : TYPES[extension];
            response.setHeader('Content-Type', type);
            response.end(readFileSync(new URL(`..${request.url}`, import.meta.url)));
        } else {
            response.setHeader('Content-Type', 'text/html');
            response.end(PAGE);
        }
    });
    return { server, results };
}

async function run_page(wasm_type) {
    const { server, results } = serve(wasm_type);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const profile = mkdtempSync(join(tmpdir(), 'dtl-js-'));
    const address = `http://127.0.0.1:${server.address().port}/`;
    const args = ['--headless', '--no-first-run', `--user-data-dir=${profile}`];
    if (process.getuid?.() === 0) {
        // Chrome refuses to run as root with its sandbox.
        args.push('--no-sandbox');
    }
    const browser = spawn(chrome, [...args, address], { stdio: 'ignore' });
    try {
        return await results;
    } finally {
        browser.kill();
        server.closeAllConnections();
        server.close();
    }
}

const options = { skip: !chrome && 'there is no Chrome', timeout: 60_000 };

test('a page can use it', options, async () => {
    for (const wasm_type of [TYPES.wasm, 'application/octet-stream']) {
        const results = await run_page(wasm_type);
        assert.equal(results.error, undefined);
        assert.equal(results.are_apart, true);
        assert.deepEqual(results.script.slice(0, 2), [4, '17']);
        assert.deepEqual(results.module, results.script);
    }
});
