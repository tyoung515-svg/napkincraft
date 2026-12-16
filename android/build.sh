#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:?Set ANDROID_HOME to the SDK with Android 35 and Build Tools 35.0.0}"
bin="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
keydir="${NAPKIN_SIGNING_DIR:-$HOME/.local/share/napkincraft-signing}"
mkdir -p build/{classes,dex,res/drawable-nodpi} ../release
node build.mjs
rsvg-convert -w 192 -h 192 ../public/mark.svg -o build/res/drawable-nodpi/napkin.png
cp AndroidManifest.xml build/AndroidManifest.xml
if [[ "${DEBUG:-0}" = 1 ]]; then sed -i 's/<application /<application android:debuggable="true" /' build/AndroidManifest.xml; fi
"$bin/aapt2" compile --dir build/res -o build/res.zip
"$bin/aapt2" link -o build/unsigned.apk -I "$jar" --manifest build/AndroidManifest.xml -A build/site build/res.zip
javac -source 8 -target 8 -bootclasspath "$bin/core-lambda-stubs.jar:$jar" -d build/classes MainActivity.java MediaFiles.java
"$bin/d8" --lib "$jar" --min-api 29 --output build/dex build/classes/app/napkincraft/mobile/*.class
python3 - <<'PY'
import zipfile
with zipfile.ZipFile("build/unsigned.apk","a") as apk:
    apk.write("build/dex/classes.dex","classes.dex")
PY
"$bin/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk
umask 077
mkdir -p "$keydir"
if [[ ! -e "$keydir/preview.p12" ]]; then
  openssl rand -hex 32 > "$keydir/password"
  keytool -genkeypair -keystore "$keydir/preview.p12" -alias napkin -storepass:file "$keydir/password" -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Napkincraft Android Preview"
fi
version=$(node -p "require('./package.json').version")
apk=../release/Napkincraft-$version-Android-preview.apk
if [[ "${DEBUG:-0}" = 1 ]]; then apk=build/test.apk; fi
"$bin/apksigner" sign --ks "$keydir/preview.p12" --ks-pass "file:$keydir/password" --out "$apk" build/aligned.apk
"$bin/apksigner" verify --verbose "$apk"
ls -lh "$apk"
