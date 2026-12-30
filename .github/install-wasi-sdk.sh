#!/bin/sh
# Usage: install-wasi-sdk.sh folder
#
# Gets the WASI SDK for the workflows, which run on Linux with an x86-64 processor. The
# checksum makes sure that it is always the same file.
set -e
version=24
checksum=c6c38aab56e5de88adf6c1ebc9c3ae8da72f88ec2b656fb024eda8d4167a0bc5
address=https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-$version
name=wasi-sdk-$version.0-x86_64-linux.tar.gz

mkdir -p "$1"
curl --fail --silent --show-error --location --output "$1/$name" "$address/$name"
echo "$checksum  $1/$name" | sha256sum --check
tar --extract --gzip --strip-components=1 --directory "$1" --file "$1/$name"
