#!/bin/sh
# Usage: build.sh [dtl-folder]
#
# Builds the package in dist/. It uses the published DTL, and the exact versions in
# core/Cargo.lock. update-core.sh changes those.
#
# With a folder, it uses the DTL in that copy of the ionzero/dtl repository, to try a
# change to DTL before it is published. This also changes test/conformance.
#
# It needs Rust with `rustup target add wasm32-wasip1`, Node with `npm install`, and the
# WASI SDK (https://github.com/WebAssembly/wasi-sdk/releases), which has a C compiler for
# WebAssembly. WASI_SDK says where that is.
set -e
if [ -n "$1" ]; then dtl=$(cd "$1" && pwd); fi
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
    if [ -n "$dtl" ]; then
        cargo build --manifest-path core/Cargo.toml --target "$target" --profile "$1" \
            --config "patch.crates-io.dtl-rs.path='$dtl/crates/dtl'"
    else
        cargo build --manifest-path core/Cargo.toml --target "$target" --profile "$1" --locked
    fi
    # The features are a list of words, so they have no quotes.
    # shellcheck disable=SC2086
    npx wasm-opt "$2" $features "core/target/$target/$1/dtl_js.wasm" -o "$3"
}

if [ -n "$dtl" ]; then
    # Cargo only takes the DTL in the folder if core/Cargo.toml asks for the version that
    # it has. This is not a change to keep, so the files are put back at the end.
    saved=$(mktemp -d)
    cp core/Cargo.toml core/Cargo.lock "$saved/"
    trap 'cp "$saved"/Cargo.* core/; rm -rf "$saved"' EXIT
    version=$(sed -n 's/^version = "\(.*\)"$/\1/p' "$dtl/crates/dtl/Cargo.toml")
    sed "s/^\(dtl = .*version = \"=\)[^\"]*/\1$version/" "$saved/Cargo.toml" > core/Cargo.toml
    cp "$dtl/conformance/cases.jsonl" "$dtl/conformance/changed.json" \
        "$dtl/crates/dtl/tests/corpus/zones.json" test/conformance/
fi
mkdir -p dist
build_core fast -O3 dist/dtl-fast.wasm
build_core small -Oz dist/dtl.wasm
node bundle.mjs
