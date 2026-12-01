#!/usr/bin/env bash
# Builds Clawd Pocket without Gradle, using Ubuntu's packaged Android tools:
#   apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
set -euo pipefail
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
[ -f "$SDK" ] || SDK=$(ls /usr/lib/android-sdk/platforms/*/android.jar | head -1)
rm -rf build && mkdir -p build/gen build/classes
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I "$SDK" -F build/app.unsigned.apk
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$SDK" -d build/classes $(find src build/gen -name '*.java')
(cd build && dalvik-exchange --dex --output=classes.dex classes && aapt add app.unsigned.apk classes.dex >/dev/null)
zipalign -f 4 build/app.unsigned.apk build/app.aligned.apk
KS=${KEYSTORE:-$HOME/.clawd-debug.keystore}
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass clawdpocket -keypass clawdpocket -alias clawd \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Clawd Pocket" >/dev/null 2>&1
apksigner sign --ks "$KS" --ks-pass pass:clawdpocket --key-pass pass:clawdpocket --out build/ClawdPocket.apk build/app.aligned.apk
apksigner verify build/ClawdPocket.apk && echo "Built build/ClawdPocket.apk"
