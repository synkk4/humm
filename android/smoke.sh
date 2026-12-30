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
    # Tap a visible mood using accessibility bounds, independent of screen size.
    read -r x y < <(python3 - <<'PYTHON'
import re, xml.etree.ElementTree as xml
for node in xml.parse("screen.xml").iter():
    if node.get("text", "").lower() == "good":
        left, top, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
        if right > left and bottom > top:
            print((left + right)//2, (top + bottom)//2)
            break
PYTHON
)
    adb shell input tap "$x" "$y"
    sleep 3
    adb logcat -d -s HummAudio:I | grep "native player started"
    exit 0
  fi
done
echo "Journal did not appear in the accessibility tree"
exit 1
