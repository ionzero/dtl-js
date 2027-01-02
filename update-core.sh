#!/bin/sh
# Usage: ./update-core.sh 7.0.1
#
# Moves this package to another version of DTL, which must be on crates.io. Build and test
# after this, and look at the changes before you commit them.
set -e
version=${1:?give the version of DTL}
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# The source of that version has the transforms for the tests, and a lock file.
git clone --quiet --depth 1 --branch "v$version" https://github.com/ionzero/dtl "$work/dtl"

sed "s/^\(dtl = .*version = \"=\)[^\"]*/\1$version/" core/Cargo.toml > "$work/Cargo.toml"
cp "$work/Cargo.toml" core/Cargo.toml
# Begins with the versions that DTL itself was tested with. Cargo removes what this package
# does not use, and adds what is missing.
cp "$work/dtl/Cargo.lock" core/Cargo.lock
cargo metadata --format-version 1 --manifest-path core/Cargo.toml > /dev/null

cp "$work/dtl/conformance/cases.jsonl" "$work/dtl/conformance/changed.json" \
    "$work/dtl/crates/dtl/tests/corpus/zones.json" test/conformance/
git --no-pager diff --stat
