#!/usr/bin/env bash
set -euo pipefail
trap 'adb exec-out screencap -p >screen.png; adb logcat -d >emulator.log' EXIT
adb install -r humm.apk
adb shell am start -W -n com.synkk4.humm/.MainActivity
for attempt in {1..12}; do
  sleep 2
  adb shell rm -f /sdcard/humm.xml
  adb shell uiautomator dump /sdcard/humm.xml || continue
  adb pull /sdcard/humm.xml screen.xml || continue
  if grep -qi 'how are you feeling' screen.xml; then
    adb shell pidof com.synkk4.humm
    exit 0
  fi
done
echo "Journal did not appear in the accessibility tree"
exit 1
