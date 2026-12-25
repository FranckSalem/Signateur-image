#!/usr/bin/env bash
# Compile l'APK. Outils (Ubuntu 24.04) :
#   sudo apt-get install -y openjdk-17-jdk-headless aapt dalvik-exchange apksigner zipalign libandroid-23-java
# Signature : variables CLE (fichier .p12) et CLE_MDP ; sans elles, une clé temporaire est créée.
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build && mkdir -p build/classes build/gen
/usr/bin/aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -A web -I "$JAR" -0 arsc -F build/base.apk
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
(cd build && /usr/bin/aapt add base.apk classes.dex >/dev/null)
/usr/bin/zipalign -f 4 build/base.apk build/aligned.apk
if [ -z "${CLE:-}" ]; then
  CLE=build/temporaire.p12; export CLE_MDP=temporaire
  keytool -genkeypair -keystore "$CLE" -storetype PKCS12 -storepass "$CLE_MDP" -alias signateur \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Signateur Image" 2>/dev/null
fi
/usr/bin/apksigner sign --ks "$CLE" --ks-key-alias signateur --ks-pass env:CLE_MDP \
  --out build/Signateur-Image.apk build/aligned.apk
/usr/bin/apksigner verify --min-sdk-version 26 build/Signateur-Image.apk
ls -l build/Signateur-Image.apk
