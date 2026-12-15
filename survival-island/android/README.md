# เกาะรอด — Android app

An offline, single-player Android build of `../index.html`: a full-screen WebView that loads the game from the app's own assets, with Three.js and the Kanit font bundled so it runs without internet. Online play needs claude.ai, so the app hides the room-code field.

Build (needs a JDK and an Android SDK with `platforms;android-34` and `build-tools;34.0.0`):

```
ANDROID_HOME=/path/to/sdk KEYSTORE=/path/to/key.jks KS_PASS=... ./build.sh <versionCode> <versionName>
```

The signed APK is written to `build/kohrod.apk`. Keep the same keystore for every release: Android refuses to update an installed app signed with a different key.

Third-party files: `three.min.js` (three.js r149, MIT License) and `fonts/` (Kanit, SIL Open Font License 1.1).
