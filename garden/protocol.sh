#!/usr/bin/env bash
# The protocol tree the app is built from: garden/.protocol.
#
# protocol/ is budlum-xyz/budlum at the commit protocol/SOURCE names and is
# never edited here. What a Garden needs beyond that commit stands in
# garden/patches/, one patch for each reason, and is applied on a copy.
#
#   garden/protocol.sh          make garden/.protocol, or leave it when it is current
#   garden/protocol.sh edit     make it a git repository with one commit for each patch
#   garden/protocol.sh save     write those commits back to garden/patches/
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
source="$here/../protocol"
patches="$here/patches"
out="${GARDEN_PROTOCOL_DIR:-$here/.protocol}"

copy() {
  rm -rf "$out"
  cp -a "$source" "$out"
}

case "${1:-}" in
  "")
    # A tree under work is left alone: it is ahead of the patches.
    if [ -d "$out/.git" ]; then
      echo "garden/.protocol is being edited; garden/protocol.sh save writes it back"
      exit 0
    fi
    stamp="$(cat "$source/SOURCE" "$patches"/*.patch | sha256sum | cut -d' ' -f1)"
    if [ "$(cat "$out/.stamp" 2>/dev/null || true)" = "$stamp" ]; then
      exit 0
    fi
    copy
    for patch in "$patches"/*.patch; do
      echo "$(basename "$patch")"
      # Without fuzz: a patch applies where it was written for or not at all.
      patch --directory "$out" --strip 1 --fuzz 0 --no-backup-if-mismatch --silent --input "$patch"
    done
    echo "$stamp" > "$out/.stamp"
    ;;
  edit)
    copy
    git -C "$out" init --quiet
    git -C "$out" add --all --force
    git -C "$out" commit --quiet --message "budlum $(cat "$source/SOURCE")"
    git -C "$out" tag source
    git -C "$out" am --quiet "$patches"/*.patch
    ;;
  save)
    rm -f "$patches"/*.patch
    # No date, hash or version of git in the files: the same commits always
    # write the same patches.
    git -C "$out" format-patch --quiet --zero-commit --no-signature --no-numbered \
      --output-directory "$patches" source
    ;;
  *)
    sed -n '2,12p' "$0" >&2
    exit 2
    ;;
esac
