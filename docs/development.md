# Development

This page is for people who work on `dtl-js`. The language and the issues are in
[ionzero/dtl](https://github.com/ionzero/dtl). The
[rules for the code](https://github.com/ionzero/dtl/blob/master/docs/development.md#rules-for-the-code)
are also there.

## Build and test

1. Install Node 22 or later, and Rust.
2. Add the WebAssembly target to Rust: `rustup target add wasm32-wasip1`.
3. Install the [WASI SDK](https://github.com/WebAssembly/wasi-sdk/releases), version 35 or
   later. Set `WASI_SDK` to its folder.
4. Put the `dtl` repository in the same folder as this repository.
5. Build the package and test it:

```sh
npm install && ./build.sh ../dtl && npm test && npm run check-types
```

## The versions of the dependencies

`core/Cargo.lock` has the exact version of each Rust package. It must be in the repository. If
it is missing or incomplete, the release does not build, and `publish.sh` refuses to publish.

Use the same versions as `dtl`. After the dependencies of `dtl` change:

1. Copy its lock file: `cp ../dtl/Cargo.lock core/Cargo.lock`.
2. Run `./build.sh ../dtl`. This removes what is not necessary, and adds what is missing.
3. Examine the changes in the lock file, and commit it.

## Release a version

All packages of DTL are released together. The `dtl` repository has the instructions, in
`docs/development.md`, and the scripts `set-version.py` and `publish.sh`.

A tag in this repository only makes a draft on the Releases page. GitHub cannot publish the
package on npm. A person does that with `publish.sh`.

A version with a hyphen, for example `7.0.0-rc1`, gets the tag `next` on npm. Users get it
only with `npm install dtl-js@next`.

## Files

| File | Function |
| --- | --- |
| `src/node.js`, `browser.js`, `inline.js` | How each of the three builds gets the WebAssembly program |
| `src/dtl.js` | The public interface |
| `src/options.js`, `helpers.js` | Read the options and the helpers of the user |
| `src/instance.js`, `wasi.js` | The WebAssembly program, and the parts of a system that it uses |
| `src/run.js` | One run: calls the helpers, and sends exceptions to the user |
| `src/message.js` | Changes JavaScript data to bytes, and bytes to data |
| `src/prepared.js`, `host-control.js` | Data that stays in WebAssembly, and data that stays in JavaScript |
| `src/zones.js` | Time zones |
| `core/src/requests.rs` | All that JavaScript can ask the program |
| `core/src/message.rs` | The same as `message.js`, in Rust |
| `core/src/host.rs`, `helper.rs`, `options.rs` | All that the program can ask JavaScript |
| `core/src/handles.rs`, `block.rs` | Engines and prepared data, and the memory for messages |

`test/conformance.test.mjs` runs the transforms that all DTL packages must pass. They come from
the `dtl` repository.
