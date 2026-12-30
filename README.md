# DTL for JavaScript

Runs DTL transforms in Node and browsers, with the DTL core as WebAssembly.

```js
import DTL from 'dtl-js';                       // or: const DTL = require('dtl-js')

DTL.apply({ price: 2.5, quantity: 4 }, '(: $price * $quantity :)');   // 10

const engine = new DTL({ timezone: 'America/Denver', time_limit_ms: 1000 });
engine.add_helpers({
    price_of: { string: (name) => prices[name] },
});
engine.apply(order, '(: price_of($item) * $quantity :)');
```

`types/index.d.ts` describes every option and function, for people and for editors.
[getdtl.org](https://getdtl.org/) describes the language.

## Using it

```sh
npm install dtl-js
```

**Node** 20 or later needs nothing else.

**Browsers** get a smaller build. With a bundler, `import DTL from 'dtl-js'` is all it
takes. This has been tested with Vite 8 and webpack 5. DTL is ready as soon as the import
is, but downloads a file `dtl.wasm`, about 480 KB with gzip.

If that does not work with your bundler, or there is none, use `dtl-js/inline`. It is one
file with everything in it, about 640 KB with gzip:

```html
<script src="node_modules/dtl-js/dist/inline.js"></script>
<script>DTL.apply(...)</script>
```

A page with a Content Security Policy has to allow WebAssembly, by adding
`'wasm-unsafe-eval'` to `script-src`. That does not allow `eval()` in JavaScript.

## Coming from DTL 6

`apply()`, `new DTL()` and `add_helpers()` work as before. These do not:

| DTL 6 | DTL 7 |
| --- | --- |
| The commands `dtl` and `dtlr` | In [ionzero/dtl](https://github.com/ionzero/dtl/releases), as programs that do not need Node |
| `return_bignumbers` | `bigint: true` for whole numbers, or `apply_json()` for every digit |
| `wants_options` in a helper | `wants_call`; see below |
| `Buffer` as the result for bytes | `Uint8Array` |
| `keyfilter`, `transform_extractor`, `transform_quoter`, `expression_parser` | Gone, and an error |
| `preserve_bytes`, `use_bignumber`, and the functions for the expression cache | Not needed, and gone |
| Files inside the package, such as `dtl-js/src/js/lib/DTL.js` | Only `dtl-js` and `dtl-js/inline` |

**Some expressions also mean something else now.** The
[specification](https://github.com/ionzero/dtl/blob/master/docs/specification.md#changes-from-dtl-60)
lists them all. Most give an error or `undefined` where DTL 6 gave something odd, but some
change without a warning. Look for these first:

- `"9" >= 18` compares as text, and is true. Values from forms and CSV files are text, so
  use `num($value) >= 18`.
- `"a" + "b"` is `undefined`. Use `"a" & "b"`.
- `$list.length` is `undefined`. Use `length($list)`.

`validate()` finds expressions that are an error, but not those that changed. Run your
transforms with both versions on real data, and compare the results.

## Helpers

A helper has a function for each type of first argument, and `*` for any other. DTL calls
the one that fits. A function by itself is the same as `*`.

```js
engine.add_helpers({
    initials: {
        aliases: ['short_name'],
        string: (name) => name[0],
        'array,object': (names) => Object.values(names).map((name) => name[0]).join(''),
    },
    // With wants_call, the first argument is about this use of the helper.
    allowed: {
        wants_call: true,
        array: (call, items, transform) => {
            const { user } = call.context;
            return items.filter((item) => call.transform({ item, user }, transform));
        },
    },
});

engine.apply(data, transform, 'out', { context: { user } });
```

Helpers cannot be `async`, because an expression needs the result right away. Get the data
first, and then call `apply()`.

## Good to know

- **Missing data** gives `undefined`, and is not an error. A malformed expression throws a
  `DTL.Error`, which has a `code` such as `'parse'`. An exception in a helper comes out of
  `apply()` as it is.
- **Numbers** are exact inside DTL: `0.1 + 0.2` is `0.3`. A result becomes the nearest
  JavaScript number.
- **Object keys** that are whole numbers come first in a JavaScript object, whatever order
  DTL gave them. `apply_json()` keeps the order.
- **Time zones** come from Node or the browser, so a result can differ if one of them has
  older rules.
- **Untrusted transforms** need a `time_limit_ms`. While a transform runs, nothing else in
  the page or the program does. Use a worker for long ones.
- **Memory** that a large transform needed is used again by the next one, but stays with
  the program until it ends.

## Speed

100,000 rows of four fields, with Node 22 on a small server with two cores:

| | Copied | `host_control()` | `prepare()` |
| --- | --- | --- | --- |
| One field of the last row | 88 ms | 0.03 ms | 0.01 ms |
| Test one field of every row | 153 ms | 607 ms | 62 ms |

- `DTL.host_control(data)` leaves the data in JavaScript and only copies what is used. It
  is for large data of which a transform uses little.
- `DTL.prepare(data)` copies once. It is for data or transforms that are used often.

DTL 6 reads JavaScript objects directly, and this version has to copy them to WebAssembly
first. So DTL 6 is still faster for small transforms, which take about 1 microsecond there
and 4 to 8 here. On the rows above it is faster if the expression is simple, and slower if
it does arithmetic or has several comparisons. Without the copy, with `prepare()`, this
version is usually faster.

## Developing and releasing

Everything about the language is in [ionzero/dtl](https://github.com/ionzero/dtl), as are
the issues. `build.sh` says what this package needs. To build it with a copy of that
repository, and so to try a change to the core:

```sh
npm install && ./build.sh ../dtl && npm test && npm run check-types
```

To release a version, when the `dtl-rs` that it uses is on crates.io:

1. Change `version` in `package.json`, and the version of `dtl-rs` in `core/Cargo.toml`.
2. Run `cargo update --manifest-path core/Cargo.toml` and `npm install`, and commit both lock
   files.
3. Tag the commit, such as `v7.0.0`. `.github/workflows/release.yml` puts it on npm.

A version such as `7.0.0-beta.1` goes on npm under `next`, so only those who ask for it with
`npm install dtl-js@next` get it.

## Source files

| File | Job |
| --- | --- |
| `src/node.js`, `browser.js`, `inline.js` | How each of the three builds gets the WebAssembly program |
| `src/dtl.js` | The public interface |
| `src/options.js`, `helpers.js` | Reading what users give |
| `src/instance.js`, `wasi.js` | The running program, and what it needs from a system |
| `src/run.js` | One run: calling helpers, and passing on exceptions |
| `src/message.js` | JavaScript data to bytes and back |
| `src/prepared.js`, `host-control.js`, `zones.js` | Data that stays on one side, and time zones |
| `core/src/requests.rs` | Everything that JavaScript can ask of the program |
| `core/src/message.rs` | The same as `message.js`, in Rust |
| `core/src/host.rs`, `helper.rs`, `options.rs` | What the program asks of JavaScript |
| `core/src/handles.rs`, `block.rs` | Engines and prepared data, and memory for messages |

`test/conformance.test.mjs` runs the transforms that every implementation of DTL must pass.
