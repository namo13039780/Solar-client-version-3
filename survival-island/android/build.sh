#!/usr/bin/env bash
# Builds an offline APK of the game. Needs ANDROID_HOME with platforms;android-34 and build-tools;34.0.0, plus a JDK.
# Usage: ANDROID_HOME=/path/to/sdk KEYSTORE=/path/key.jks KS_PASS=secret ./build.sh [versionCode] [versionName]
set -euo pipefail
cd "$(dirname "$0")"
VC=${1:-1}; VN=${2:-1.0}
BT=$ANDROID_HOME/build-tools/34.0.0; JAR=$ANDROID_HOME/platforms/android-34/android.jar
rm -rf build && mkdir -p build/gen build/classes build/assets/fonts
# offline copy of the game: local three.js and fonts first, CDN only as a fallback
cp ../index.html build/assets/index.html
cp three.min.js build/assets/ && cp fonts/*.woff2 build/assets/fonts/ && cp fonts/kanit.css build/assets/
python3 - <<'PY'
import re
p='build/assets/index.html';s=open(p,encoding='utf-8').read()
s=s.replace("for(const s of['https://cdn.jsdelivr","for(const s of['three.min.js','https://cdn.jsdelivr",1)
s=re.sub(r'<link rel="preconnect" href="https://fonts.googleapis.com">\s*<link href="https://fonts.googleapis.com[^"]*" rel="stylesheet">','<link href="kanit.css" rel="stylesheet">',s)
s=s.replace('<script>\n{','<script>window.__APK=1;</script>\n<script>\n{',1)
assert 'three.min.js' in s and 'kanit.css' in s and '__APK=1' in s
open(p,'w',encoding='utf-8').write(s)
PY
"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml -A build/assets --java build/gen build/res.zip \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VC" --version-name "$VN"
javac -source 8 -target 8 -nowarn -Xlint:-options -cp "$JAR" -d build/classes $(find src build/gen -name '*.java')
"$BT/d8" --release --lib "$JAR" --min-api 24 --output build $(find build/classes -name '*.class')
(cd build && zip -qj base.apk classes.dex)
"$BT/zipalign" -f -p 4 build/base.apk build/aligned.apk
"$BT/apksigner" sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --out build/kohrod.apk build/aligned.apk
"$BT/apksigner" verify build/kohrod.apk && echo "built build/kohrod.apk"
