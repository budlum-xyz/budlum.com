#!/usr/bin/env bash
# Sign the APK that was built and tested, and write what the release carries:
# the APK, its SHA-256 and the SHA-256 of the signing certificate.
#
#   garden/sign.sh <unsigned.apk> <directory>
#
# Needs apksigner and zipalign of Android build tools 35 or later, and in the
# environment GARDEN_KEYSTORE_FILE, GARDEN_KEYSTORE_PASSWORD, GARDEN_KEY_ALIAS
# and GARDEN_KEY_PASSWORD.
set -euo pipefail

unsigned="${1:?the unsigned APK}"
out="${2:?the directory to write to}"
: "${GARDEN_KEYSTORE_FILE:?}" "${GARDEN_KEYSTORE_PASSWORD:?}" "${GARDEN_KEY_ALIAS:?}" "${GARDEN_KEY_PASSWORD:?}"
export GARDEN_KEYSTORE_PASSWORD GARDEN_KEY_PASSWORD

mkdir -p "$out"
apk="$out/budlum-garden.apk"
# Signature schemes 2 and 3: every Android the app runs on checks them.
apksigner sign --ks "$GARDEN_KEYSTORE_FILE" --ks-key-alias "$GARDEN_KEY_ALIAS" \
  --ks-pass env:GARDEN_KEYSTORE_PASSWORD --key-pass env:GARDEN_KEY_PASSWORD \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$apk" "$unsigned"
# Signing keeps the libraries where they can be loaded in place.
zipalign -c -P 16 4 "$apk"
apksigner verify --min-sdk-version 29 --print-certs "$apk" > "$out/signer.txt"
sed -n 's/^Signer #1 certificate SHA-256 digest: //p' "$out/signer.txt" > "$apk.cert-sha256"
test -s "$apk.cert-sha256"
rm -f "$out/signer.txt" "$apk.idsig"
(cd "$out" && sha256sum budlum-garden.apk > budlum-garden.apk.sha256 && cat budlum-garden.apk.sha256)
