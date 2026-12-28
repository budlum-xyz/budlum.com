#!/usr/bin/env bash
# Sign the APK that was built and tested, and put it where the site takes it
# from: garden/release/budlum-garden-<version>.apk beside its SHA-256.
#
#   garden/sign.sh <unsigned.apk>
#
# Needs apksigner, zipalign and aapt2 of the Android build tools, and in the
# environment GARDEN_KEYSTORE_FILE, or the file's bytes in base64 as
# GARDEN_KEYSTORE_BASE64, with GARDEN_KEYSTORE_PASSWORD, GARDEN_KEY_ALIAS and
# GARDEN_KEY_PASSWORD. A phone takes an update only with the key it knows, so
# a key other than the one garden/certificate.sha256 names is refused.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
unsigned="${1:?the unsigned APK}"
: "${GARDEN_KEYSTORE_FILE:=}" "${GARDEN_KEYSTORE_BASE64:=}" "${GARDEN_KEYSTORE_PASSWORD:?}" "${GARDEN_KEY_ALIAS:?}" "${GARDEN_KEY_PASSWORD:?}"
export GARDEN_KEYSTORE_PASSWORD GARDEN_KEY_PASSWORD

version="$(aapt2 dump badging "$unsigned" | sed -n "s/^package: name='com\.budlum\.garden' .*versionName='\([0-9]*\.[0-9]*\.[0-9]*\)'.*/\1/p")"
if [ -z "$version" ]; then echo "$unsigned is not a version of the Garden app" >&2; exit 1; fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
if [ -z "$GARDEN_KEYSTORE_FILE" ]; then
  : "${GARDEN_KEYSTORE_BASE64:?the key, in base64}"
  GARDEN_KEYSTORE_FILE="$work/key"
  (umask 077 && printf '%s' "$GARDEN_KEYSTORE_BASE64" | tr -d '[:space:]' | base64 -d > "$GARDEN_KEYSTORE_FILE")
fi
name="budlum-garden-$version.apk"
# Signature schemes 2 and 3: every Android the app runs on checks them.
apksigner sign --ks "$GARDEN_KEYSTORE_FILE" --ks-key-alias "$GARDEN_KEY_ALIAS" \
  --ks-pass env:GARDEN_KEYSTORE_PASSWORD --key-pass env:GARDEN_KEY_PASSWORD \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false --out "$work/$name" "$unsigned"
zipalign -c 4 "$work/$name"
signer="$(apksigner verify --min-sdk-version 29 --print-certs "$work/$name" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p')"
if [ "$signer" != "$(tr -d '[:space:]' < "$here/certificate.sha256")" ]; then
  echo "this key is not the one garden/certificate.sha256 names" >&2
  exit 1
fi

# One version lies there: the newest. The files for computers stay until
# their own release puts others in their place.
mkdir -p "$here/release"
rm -f "$here/release/budlum-garden-"*.apk "$here/release/budlum-garden-"*.apk.sha256
cp "$work/$name" "$here/release/$name"
(cd "$here/release" && sha256sum "$name" | tee "$name.sha256")
