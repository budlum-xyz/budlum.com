#!/usr/bin/env bash
# The app on the emulator that is running: its tests, and then a look at it.
# The pictures and the app's own log end in this job's log, where anyone can
# read them without downloading anything. GARDEN_DEV names the app's native half
# for this computer, which is then the second phone.
set -uo pipefail
cd "$(dirname "$0")/../android"

said() { adb logcat -d -v time BudlumGarden:V AndroidRuntime:E DEBUG:F libc:F '*:S' | tail -n "$1"; }

beside="$(mktemp -d)"
invited=()
if [ -n "${GARDEN_DEV:-}" ]; then
  python3 ../tests/neighbour.py "$GARDEN_DEV" "$beside/invite" > "$beside/log" 2>&1 &
  neighbour=$!
  for _ in $(seq 180); do [ -s "$beside/invite" ] && break; sleep 1; done
  if [ ! -s "$beside/invite" ]; then cat "$beside/log"; exit 1; fi
  invited=("-Pandroid.testInstrumentationRunnerArguments.invite=$(cat "$beside/invite")")
fi

adb logcat -c || true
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
  adb exec-out screencap -p | base64 -w 160
  echo "PICTURE END"
  echo "::endgroup::"
}

# The app as a person meets it: closed, opening, open, on a screen of the size
# most phones have.
adb shell wm size 720x1600
adb shell wm density 320
adb install -r -g app/build/outputs/apk/debug/app-debug.apk
adb shell am start -W -n com.budlum.garden/.MainActivity
sleep 4
picture closed
size="$(adb shell wm size | tail -1 | tr -dc '0-9x')"
adb shell input tap $((${size%x*} / 2)) $((${size#*x} / 2))
sleep 1
picture opening
sleep 9
picture site
adb shell am start -W -n com.budlum.garden/.MainActivity
sleep 4
picture open
echo "::group::What the app said"; said 60; echo "::endgroup::"
exit "$tests"
