#!/data/data/com.termux/files/usr/bin/bash
# Build Codebot Quest APK without Gradle:
#   aapt2 (resources + manifest + assets) -> javac -> d8 -> apksigner
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
ANDROID_JAR="${ANDROID_JAR:-$HOME/android-sdk/platforms/android-35/android.jar}"
if [ ! -f "$ANDROID_JAR" ]; then
  for c in "$PREFIX/home/android-sdk/platforms/android-35/android.jar" \
           "/data/user/0/ai.antigem/files/home/android-sdk/platforms/android-35/android.jar" \
           "$HOME/android-sdk/platforms/android-34/android.jar"; do
    [ -f "$c" ] && ANDROID_JAR="$c" && break
  done
fi
[ -f "$ANDROID_JAR" ] || { echo "android.jar not found (set ANDROID_JAR)" >&2; exit 1; }

VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.0.0}"
OUT_APK="$PROJECT_DIR/dist/CodebotQuest-v${VERSION_NAME}.apk"

BUILD_DIR="$PROJECT_DIR/build"
GEN_DIR="$BUILD_DIR/gen"
OBJ_DIR="$BUILD_DIR/obj"
DEX_DIR="$BUILD_DIR/dex"
rm -rf "$BUILD_DIR"
mkdir -p "$GEN_DIR" "$OBJ_DIR" "$DEX_DIR" "$PROJECT_DIR/dist"

echo "==> [1/6] aapt2 compile resources"
aapt2 compile --dir res -o "$BUILD_DIR/res.zip"

echo "==> [2/6] aapt2 link (manifest + assets)"
aapt2 link \
  -o "$BUILD_DIR/unsigned-unaligned.apk" \
  -I "$ANDROID_JAR" \
  --manifest AndroidManifest.xml \
  -A assets \
  --java "$GEN_DIR" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  "$BUILD_DIR/res.zip"

echo "==> [3/6] javac"
javac -encoding UTF-8 -source 1.8 -target 1.8 \
  -bootclasspath "$ANDROID_JAR" \
  -classpath "$ANDROID_JAR" \
  -d "$OBJ_DIR" \
  $(find "$GEN_DIR" src -name '*.java')

echo "==> [4/6] d8 -> classes.dex"
d8 --release --min-api 24 --lib "$ANDROID_JAR" --output "$DEX_DIR" $(find "$OBJ_DIR" -name '*.class')

echo "==> [5/6] package"
cp "$BUILD_DIR/unsigned-unaligned.apk" "$BUILD_DIR/unsigned.apk"
(cd "$DEX_DIR" && zip -q -j "$BUILD_DIR/unsigned.apk" classes.dex)

# Optional zipalign when available (not required for installation).
if command -v zipalign >/dev/null 2>&1; then
  zipalign -f 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/unsigned-aligned.apk"
  SIGN_INPUT="$BUILD_DIR/unsigned-aligned.apk"
else
  SIGN_INPUT="$BUILD_DIR/unsigned.apk"
fi

echo "==> [6/6] sign"
KS_DIR="$PROJECT_DIR/keystore"
KS="$KS_DIR/codebot.keystore"
KS_PASS="${KS_PASS:-codebotquest}"
KS_ALIAS="${KS_ALIAS:-codebot}"
if [ ! -f "$KS" ]; then
  mkdir -p "$KS_DIR"
  keytool -genkeypair -v \
    -keystore "$KS" \
    -alias "$KS_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Codebot Quest, OU=Kids, O=Codebot Quest, L=Local, ST=Local, C=US" >/dev/null
fi

rm -f "$OUT_APK"
apksigner sign \
  --ks "$KS" --ks-key-alias "$KS_ALIAS" \
  --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --min-sdk-version 24 \
  --out "$OUT_APK" "$SIGN_INPUT"

echo "==> Verifying signature"
apksigner verify --verbose --min-sdk-version 24 "$OUT_APK" | sed -n '1,12p'

echo "==> Built: $OUT_APK ($(du -h "$OUT_APK" | cut -f1))"
