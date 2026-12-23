#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/../android"
picture() {
  echo "::group::picture $1"
  echo "PICTURE $1"
  adb exec-out screencap -p | base64 -w 160
  echo "PICTURE END"
  echo "::endgroup::"
}
look() {
  adb shell wm size "$2"
  adb shell wm density 320
  adb shell settings put system font_scale "$3"
  sleep 2
  adb shell am force-stop com.budlum.garden
  adb shell pm clear com.budlum.garden
  adb shell pm grant com.budlum.garden android.permission.POST_NOTIFICATIONS
  adb shell cmd locale set-app-locales com.budlum.garden --user 0 --locales tr-TR
  adb shell am start -W -n com.budlum.garden/.MainActivity
  sleep 4
  picture "$1-closed"
  adb shell input tap 360 "$4"
  sleep 1
  picture "$1-opening"
  sleep 10
  adb shell am start -W -n com.budlum.garden/.MainActivity
  sleep 4
  picture "$1-open"
}
adb install -r -g app/build/outputs/apk/debug/app-debug.apk
look usual 720x1600 1.0 740
adb shell cmd statusbar expand-notifications
sleep 3
picture usual-notification
adb shell cmd statusbar collapse
look small 720x1280 1.0 580
look letters 720x1600 1.3 700
