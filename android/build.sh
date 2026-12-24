#!/usr/bin/env bash
# Builds the Android app with the SDK's own tools, no Gradle: ./android/build.sh [debug]
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1); JAR=$(ls -d "$SDK"/platforms/android-36/android.jar)
VERSION=$(node -p 'require("../package.json").version'); CODE=$(node -p 'const [a,b,c]=require("../package.json").version.split(".").map(Number); a*10000+b*100+c')
KIND=${1:-release}; OUT=build/$KIND; rm -rf "$OUT"; mkdir -p "$OUT"/{assets/www/server,gen,classes,dex}

cp -r ../public ../shared "$OUT/assets/www/"; cp ../server/{room,worker,match,bots,nav}.js "$OUT/assets/www/server/"
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml -A "$OUT/assets" --java "$OUT/gen" \
  --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$VERSION" $([ "$KIND" = debug ] && echo --debug-mode) "$OUT/res.zip"
javac -nowarn -Xlint:-options --release 17 -cp "$JAR" -d "$OUT/classes" src/app/tapu/*.java
"$BT/d8" --release --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
python3 -c 'import sys,zipfile; zipfile.ZipFile(sys.argv[1],"a",zipfile.ZIP_DEFLATED).write(sys.argv[2],"classes.dex")' "$OUT/base.apk" "$OUT/dex/classes.dex"
"$BT/zipalign" -f -P 16 4 "$OUT/base.apk" "$OUT/aligned.apk"

# Updates only install over an app signed with the same key, so this one is made once and kept.
if [ ! -f tapu.keystore ]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > keystore.pass)
  keytool -genkeypair -keystore tapu.keystore -storetype PKCS12 -storepass:file keystore.pass -alias tapu -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Tapu" 2>/dev/null
fi
APK=tapu-$VERSION$([ "$KIND" = debug ] && echo -debug || true).apk
"$BT/apksigner" sign --ks tapu.keystore --ks-pass file:keystore.pass --out "$APK" "$OUT/aligned.apk"; rm -f "$APK.idsig"
"$BT/apksigner" verify "$APK" && echo "android/$APK ($(du -h "$APK" | cut -f1))"
