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
4. Build the package and test it:

```sh
npm ci && ./build.sh && npm test && npm run check-types
```

## Change the version of DTL

This package has one exact version of DTL, which comes from crates.io. `core/Cargo.lock` has the exact
version of each Rust package. The build does not use other versions.

To use a different version of DTL, after it is published:

1. Run `./update-core.sh 7.0.1`, with the correct version.
2. Examine the changes, and then build the package and test it.
3. Commit the changes.

To try a change to DTL that is not published, put the `dtl` repository in the same folder as
this repository, and run `./build.sh ../dtl`. This does not change `core/Cargo.lock`, but it changes the
transforms in `test/conformance`.

## Release a version

The first two numbers of the version must be those of the DTL in the package. The last number
is for this repository, and does not depend on that of DTL.

1. Change the version: `npm version --no-git-tag-version 7.0.1`, with the correct version.
2. Commit the changes and push them.
3. Tag the commit, for example `v7.0.1`, and push the tag.
4. Wait until there is a draft on the Releases page, and examine it.
5. Run `./publish.sh --dry-run 7.0.1`. It does all the checks, and shows the commands.
6. Run `./publish.sh 7.0.1`. It asks before it publishes.

GitHub cannot publish the package on npm. It has no password, token or permission for it. Do
not add one. `publish.sh` uses your login, thus run `npm login` and `gh auth login` first.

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
