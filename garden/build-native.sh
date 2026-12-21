#!/usr/bin/env bash
# Build the Garden app's native half for every app ABI and write its Kotlin
# bindings where the app build reads them.
#
#   garden/build-native.sh            both ABIs and the bindings
#   garden/build-native.sh bindings   the bindings alone (host build)
#
# Needs ANDROID_NDK_HOME (NDK 27.2.12479018), protoc and a Rust toolchain
# with the aarch64-linux-android and x86_64-linux-android targets.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
ffi="$here/ffi"
app="$here/android/app"
api=29

cd "$ffi"
# Reproducible: no path of this machine in the library.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/home --remap-path-prefix=$here=/garden"
export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-0}"

# UniFFI stores binding metadata in a custom section of the cdylib. Keep that
# section intact for the host build used to generate Kotlin; the app ABIs below
# still use the normal release profile and remain stripped.
CARGO_PROFILE_RELEASE_STRIP=none cargo build --locked --release --lib
mkdir -p "$app/build/generated/source/uniffi/kotlin"
CARGO_PROFILE_RELEASE_STRIP=none cargo run --locked --release --features cli --bin uniffi-bindgen -- \
  generate --library "$ffi/target/release/libbudlum_garden_ffi.so" \
  --language kotlin --no-format --out-dir "$app/build/generated/source/uniffi/kotlin"

if [ "${1:-}" = "bindings" ]; then
  exit 0
fi

: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to NDK 27.2.12479018}"
toolchain="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin"
for pair in "aarch64-linux-android:arm64-v8a" "x86_64-linux-android:x86_64"; do
  target="${pair%%:*}"
  abi="${pair##*:}"
  upper="$(echo "$target" | tr 'a-z-' 'A-Z_')"
  lower="$(echo "$target" | tr '-' '_')"
  export "CARGO_TARGET_${upper}_LINKER=$toolchain/${target}${api}-clang"
  export "CC_${lower}=$toolchain/${target}${api}-clang"
  export "AR_${lower}=$toolchain/llvm-ar"
  # 16 KB pages: the library loads on devices with either page size.
  RUSTFLAGS="$RUSTFLAGS -C link-arg=-Wl,-z,max-page-size=16384" \
    cargo build --locked --release --lib --target "$target"
  mkdir -p "$app/src/main/jniLibs/$abi"
  cp "$ffi/target/$target/release/libbudlum_garden_ffi.so" "$app/src/main/jniLibs/$abi/"
done
