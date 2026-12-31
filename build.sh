#!/bin/sh
# Usage: build.sh dtl-folder [cargo option]...
#
# Builds the package in dist/ with the DTL in a copy of the ionzero/dtl repository. This
# also brings test/conformance up to date with that copy.
#
# With the option --locked, it fails if core/Cargo.lock does not have the exact version of
# everything in the package. A release is built like that.
#
# It needs Rust with `rustup target add wasm32-wasip1`, Node with `npm install`, and the
# WASI SDK (https://github.com/WebAssembly/wasi-sdk/releases), which has a C compiler for
# WebAssembly. WASI_SDK says where that is.
set -e
core=$(cd "${1:?give the folder of the dtl repository}" && pwd)
shift
cargo_options=$*
cd "$(dirname "$0")"
sdk=${WASI_SDK:?set WASI_SDK to the folder of the WASI SDK}
target=wasm32-wasip1
libraries="$sdk/share/wasi-sysroot/lib/$target"

# For the C code of PCRE2, which is always built and never taken from the system.
export PCRE2_SYS_STATIC=1
export CC_wasm32_wasip1="$sdk/bin/clang"
export AR_wasm32_wasip1="$sdk/bin/llvm-ar"

# Links with the SDK's libraries, and not with those that come with Rust, so that the
# result does not depend on how Rust was installed. "reactor" is what WASI calls a
# library: _initialize() prepares it, and there is no main().
export CARGO_TARGET_WASM32_WASIP1_LINKER="$sdk/bin/wasm-ld"
export RUSTFLAGS="-L $libraries -C link-self-contained=no -C linker-flavor=wasm-ld \
    -C link-arg=$libraries/crt1-reactor.o -C link-arg=--export=_initialize"

# WebAssembly gained some instructions over the years. These are in all browsers since
# 2022, and the optimizer may use them.
features="--enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    --enable-mutable-globals --enable-multivalue --enable-reference-types"

# Usage: build_core profile optimization result
build_core() {
    export CFLAGS_wasm32_wasip1="--sysroot=$sdk/share/wasi-sysroot \
        -include $PWD/core/no-jit.h $2"
    # The options and the features are lists of words, so they have no quotes.
    # shellcheck disable=SC2086
    cargo build --manifest-path core/Cargo.toml --target "$target" --profile "$1" \
        --config "patch.crates-io.dtl-rs.path='$core/crates/dtl'" $cargo_options
    # shellcheck disable=SC2086
    npx wasm-opt "$2" $features "core/target/$target/$1/dtl_js.wasm" -o "$3"
}

cp "$core/conformance/cases.jsonl" "$core/conformance/changed.json" \
    "$core/crates/dtl/tests/corpus/zones.json" test/conformance/
mkdir -p dist
build_core fast -O3 dist/dtl-fast.wasm
build_core small -Oz dist/dtl.wasm
node bundle.mjs
