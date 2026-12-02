#!/bin/sh
# Builds PixelRealms.apk without Gradle.
# Needs: JDK, and the Ubuntu packages android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner.
# Usage: sh build.sh <path to single-file PixelRealms.html> <keystore.jks> <keystore password>
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
HTML=$1; KS=$2; PW=$3
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
OUT=$HERE/build
rm -rf "$OUT"; mkdir -p "$OUT/obj" "$OUT/assets"
cp "$HTML" "$OUT/assets/index.html"
javac --release 8 -nowarn -classpath "$JAR" -d "$OUT/obj" "$HERE"/src/com/pixelrealms/game/*.java
dalvik-exchange --dex --output="$OUT/classes.dex" "$OUT/obj"
aapt package -f -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -A "$OUT/assets" -I "$JAR" -F "$OUT/unaligned.apk" -0 arsc
(cd "$OUT" && aapt add unaligned.apk classes.dex >/dev/null)
zipalign -p -f 4 "$OUT/unaligned.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KS" --ks-pass "pass:$PW" --out "$OUT/PixelRealms.apk" "$OUT/aligned.apk"
apksigner verify "$OUT/PixelRealms.apk"
echo "$OUT/PixelRealms.apk"
