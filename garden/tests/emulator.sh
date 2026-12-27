#!/usr/bin/env bash
# The app on the emulator that is running: its tests, and then a look at it.
# The pictures and the app's own log end in this job's log, where anyone can
# read them without downloading anything. GARDEN_DEV names the app's native half
# for this computer, which is then the second phone.
set -uo pipefail
cd "$(dirname "$0")/../android"

beside="$(mktemp -d)"
# Whatever the phone says is written down while it says it. An emulator can
# go, and nothing asked of it after that is ever answered: each question has
# an end.
said() {
  grep -aE ' ([VDIWEF]/BudlumGarden|E/AndroidRuntime|F/(DEBUG|libc)|[WE]/ActivityTaskManager)' "$beside/phone" | grep -avE 'Cannot compute consensus validator set hash' | tail -n "$1"
}
phone() { timeout 60 adb "$@"; }
invited=()
if [ -n "${GARDEN_DEV:-}" ]; then
  python3 ../tests/neighbour.py "$GARDEN_DEV" "$beside/invite" > "$beside/log" 2>&1 &
  neighbour=$!
  for _ in $(seq 180); do [ -s "$beside/invite" ] && break; sleep 1; done
  if [ ! -s "$beside/invite" ]; then cat "$beside/log"; exit 1; fi
  invited=("-Pandroid.testInstrumentationRunnerArguments.invite=$(cat "$beside/invite")")
fi

phone logcat -c || true
adb logcat -v time > "$beside/phone" 2> /dev/null &
listens=$!
./gradlew --no-daemon --dependency-verification lenient connectedDebugAndroidTest "${invited[@]}"
tests=$?
if [ -n "${neighbour:-}" ]; then
  # She has seen everything of the phone by the time its tests are over, or
  # she never will.
  if [ "$tests" -ne 0 ]; then kill "$neighbour"; fi
  wait "$neighbour" || tests=1
  echo "::group::The phone beside the emulator"; tail -n 200 "$beside/log"; echo "::endgroup::"
fi
echo "::group::What the app said"; said 300; echo "::endgroup::"

picture() {
  echo "::group::picture $1"
  echo "PICTURE $1"
  phone exec-out screencap -p | base64 -w 160
  echo "PICTURE END"
  echo "::endgroup::"
}

# The app as a person meets it, on a screen of the size most phones have: off,
# opening, on with its groups, and the page in the browser. Then the question
# a page asks, and its yes. The switch is in the middle of the screen, a little
# under a quarter of it down.
phone shell wm size 720x1600
phone shell wm density 320
phone install -r -g app/build/outputs/apk/debug/app-debug.apk
phone shell am start -W -n com.budlum.garden/.MainActivity
sleep 4
picture off
phone shell input tap 360 440
sleep 1
picture opening
sleep 8
picture on
phone shell am start -W -n com.budlum.garden/.PairActivity
sleep 9
picture page
echo "::group::What the app said"; said 60; echo "::endgroup::"
if [ "$(phone get-state 2> /dev/null)" != device ]; then
  echo "::warning::the emulator was gone before the last picture"
  sudo dmesg | grep -iE 'killed process|out of memory|segfault|trap' | tail -n 20
  tail -n 60 "$beside/phone"
fi
kill "$listens" 2> /dev/null
exit "$tests"
