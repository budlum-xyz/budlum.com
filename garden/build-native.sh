#!/usr/bin/env bash
# Build the Garden app's native half and write its Kotlin bindings where the
# app build reads them.
#
#   garden/build-native.sh                  both ABIs and the bindings
#   garden/build-native.sh arm64-v8a        one ABI and the bindings
#   garden/build-native.sh x86_64           the other one
#
# Needs ANDROID_NDK_HOME (NDK 27.2.12479018), protoc and a Rust toolchain
# with the target of each ABI: aarch64-linux-android, x86_64-linux-android.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
ffi="$here/ffi"
app="$here/android/app"
target_dir="${CARGO_TARGET_DIR:-$ffi/target}"
api=29

: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to NDK 27.2.12479018}"
toolchain="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin"

"$here/protocol.sh"
cd "$ffi"

# The binding generator runs on this machine and is not in the app.
CARGO_TARGET_DIR="$here/bindgen/target" cargo build --locked --release --manifest-path "$here/bindgen/Cargo.toml"

# Reproducible: no path of this machine in the library.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=$HOME=/home --remap-path-prefix=$here=/garden"
export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-0}"

library() {
  local abi="$1" target upper lower built
  case "$abi" in
    arm64-v8a) target=aarch64-linux-android ;;
    x86_64) target=x86_64-linux-android ;;
    *) echo "no such ABI: $abi" >&2; exit 2 ;;
  esac
  upper="$(echo "$target" | tr 'a-z-' 'A-Z_')"
  lower="$(echo "$target" | tr '-' '_')"
  export "CARGO_TARGET_${upper}_LINKER=$toolchain/${target}${api}-clang"
  export "CC_${lower}=$toolchain/${target}${api}-clang"
  export "AR_${lower}=$toolchain/llvm-ar"
  # 16 KB pages: the library loads on devices with either page size.
  RUSTFLAGS="$RUSTFLAGS -C link-arg=-Wl,-z,max-page-size=16384" \
    cargo build --locked --release --lib --target "$target"
  built="$target_dir/$target/release/libbudlum_garden_ffi.so"
  # The bindings are read out of the library's symbols, so before they go.
  mkdir -p "$app/build/generated/source/uniffi/kotlin"
  "$here/bindgen/target/release/budlum-garden-bindgen" generate --library "$built" \
    --language kotlin --no-format --metadata-no-deps --out-dir "$app/build/generated/source/uniffi/kotlin"
  mkdir -p "$app/src/main/jniLibs/$abi"
  "$toolchain/llvm-strip" --strip-unneeded -o "$app/src/main/jniLibs/$abi/libbudlum_garden_ffi.so" "$built"
  ls -l "$app/src/main/jniLibs/$abi/"
}

if [ $# -eq 0 ]; then
  set -- arm64-v8a x86_64
fi
for abi in "$@"; do
  library "$abi"
done
