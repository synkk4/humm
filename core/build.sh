#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v wasm-ld >/dev/null && [[ -z ${BLOOD_WASM_LD:-} ]]; then
  export BLOOD_WASM_LD="$(rustc --print sysroot)/lib/rustlib/$(rustc -vV | sed -n 's/^host: //p')/bin/gcc-ld/wasm-ld"
fi
blood check
blood test
blood lint
blood build --release --opt s --target wasm32-unknown --emit cdylib -o ../src/humm.wasm
chmod 644 ../src/humm.wasm
