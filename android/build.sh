#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tools=../ui/.android-tools
if [[ -z ${ANDROID_HOME:-} && -d $tools/sdk ]]; then
  tools=$(realpath "$tools")
  export JAVA_HOME="$tools/jdk" ANDROID_HOME="$tools/sdk" GRADLE_USER_HOME="$tools/gradle"
  export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$PATH"
fi
export NDK_HOME="${NDK_HOME:-$ANDROID_HOME/ndk/28.2.13676358}"
project=src-tauri/gen/android
if [[ ! -e $project/gradlew ]]; then
  npx tauri android init --ci
fi
main=$project/app/src/main
cp android/MainActivity.kt "$main/java/com/synkk4/humm/"
if ! grep -q ACCESS_LOCAL_NETWORK "$main/AndroidManifest.xml"; then
  sed -i '/android.permission.INTERNET/a\    <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />' "$main/AndroidManifest.xml"
fi
if ! grep -q android.permission.VIBRATE "$main/AndroidManifest.xml"; then
  sed -i '/android.permission.INTERNET/a\    <uses-permission android:name="android.permission.VIBRATE" />' "$main/AndroidManifest.xml"
fi
icons=$(mktemp -d)
trap 'rm -rf "$icons"' EXIT
npx tauri icon src-tauri/icons/icon.png --output "$icons"
cp -R "$icons/android"/. "$main/res/"
npx tauri android build --apk --ci "$@"
apk=$(find "$project/app/build/outputs/apk" -name '*release-unsigned.apk' -printf '%T@ %p\n' | sort -nr | head -1 | cut -d' ' -f2-)
: "${apk:?no release APK found}"
build="$ANDROID_HOME/build-tools/37.0.0"
keys="${HUMM_SIGNING_DIR:-$HOME/.local/share/humm-signing}"
mkdir -p artifacts
"$build/zipalign" -f -P 16 4 "$apk" "$icons/aligned.apk"
"$build/apksigner" sign --ks "$keys/humm.p12" --ks-pass "file:$keys/password" --out artifacts/humm.apk "$icons/aligned.apk"
"$build/apksigner" verify --verbose artifacts/humm.apk
"$build/zipalign" -c -P 16 4 artifacts/humm.apk
