#!/bin/sh
# Usage: install-wasi-sdk.sh folder
#
# Gets the WASI SDK for the workflows, which run on Linux with an x86-64 processor. The
# checksum makes sure that it is always the same file.
#
# The workflows use the newest Rust, and its standard library needs the C library in the
# SDK. If the linker says "undefined symbol" after an update of Rust, take a newer SDK.
set -e
version=35
checksum=92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72
address=https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-$version
name=wasi-sdk-$version.0-x86_64-linux.tar.gz

mkdir -p "$1"
curl --fail --silent --show-error --location --output "$1/$name" "$address/$name"
echo "$checksum  $1/$name" | sha256sum --check
tar --extract --gzip --strip-components=1 --directory "$1" --file "$1/$name"
