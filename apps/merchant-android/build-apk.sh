#!/usr/bin/env bash
# Builds the Meera Foodi Merchant Android APK without Gradle:
# aapt2 + javac + d8 + zipalign + apksigner.
# Requirements: Java 17 (javac, keytool), Android SDK (build-tools, platforms/android-*), zip.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK" ] || [ ! -d "$SDK" ]; then
  echo "ERROR: Android SDK not found. Set ANDROID_HOME (or ANDROID_SDK_ROOT)." >&2
  exit 1
fi

BT_DIR="$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -n 1 || true)"
if [ -z "$BT_DIR" ]; then
  echo "ERROR: No build-tools found under $SDK/build-tools" >&2
  exit 1
fi
AAPT2="$BT_DIR/aapt2"
ZIPALIGN="$BT_DIR/zipalign"
APKSIGNER="$BT_DIR/apksigner"
D8="$BT_DIR/d8"
for tool in "$AAPT2" "$ZIPALIGN" "$APKSIGNER" "$D8"; do
  if [ ! -x "$tool" ]; then echo "ERROR: missing $tool" >&2; exit 1; fi
done

if [ -f "$SDK/platforms/android-34/android.jar" ]; then
  PLATFORM_JAR="$SDK/platforms/android-34/android.jar"
else
  PLATFORM_JAR="$(ls "$SDK"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -n 1 || true)"
fi
if [ -z "$PLATFORM_JAR" ] || [ ! -f "$PLATFORM_JAR" ]; then
  echo "ERROR: No platforms/android-*/android.jar found in $SDK/platforms" >&2
  exit 1
fi

VERSION_NAME="${VERSION_NAME:-1.0.1}"
VERSION_CODE="${VERSION_CODE:-2}"
BUILD="$HERE/build"
OUT="$BUILD/MeeraFoodiMerchant-v$VERSION_NAME.apk"

echo "==> SDK build-tools: $(basename "$BT_DIR") | platform jar: $PLATFORM_JAR"
echo "==> Version: $VERSION_NAME ($VERSION_CODE)"

rm -rf "$BUILD"
mkdir -p "$BUILD/gen" "$BUILD/classes" "$BUILD/dex"

# 1. Compile resources and link the base APK, bundling brand assets, fonts
#    and the offline page from assets/ (served through appassets.androidplatform.net).
if [ ! -d "$HERE/assets" ]; then
  echo "ERROR: missing assets directory: $HERE/assets" >&2
  exit 1
fi
"$AAPT2" compile --dir "$HERE/res" -o "$BUILD/res.zip"
"$AAPT2" link \
  -o "$BUILD/base-unsigned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$HERE/AndroidManifest.xml" \
  -A "$HERE/assets" \
  --java "$BUILD/gen" \
  --min-sdk-version 23 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay \
  "$BUILD/res.zip"

# 2. Compile Java sources (shell activity, APK provider + generated R class).
find "$BUILD/gen" "$HERE/src" -name '*.java' > "$BUILD/sources.txt"
javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options \
  -bootclasspath "$PLATFORM_JAR" -classpath "$PLATFORM_JAR" \
  -d "$BUILD/classes" @"$BUILD/sources.txt"

# 3. Dex the classes.
"$D8" --release --lib "$PLATFORM_JAR" --min-api 23 --output "$BUILD/dex" \
  $(find "$BUILD/classes" -name '*.class')

# 4. Add classes.dex, align, sign.
cp "$BUILD/base-unsigned.apk" "$BUILD/unaligned.apk"
(cd "$BUILD/dex" && zip -q -j "$BUILD/unaligned.apk" classes.dex)
"$ZIPALIGN" -f -p 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"

KEYSTORE="${MEERA_KEYSTORE_PATH:-$BUILD/release.keystore}"
KS_PASS="${ANDROID_KEYSTORE_PASSWORD:-meera-foodi-release}"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-meerafoodi}"
if [ -n "${ANDROID_KEYSTORE_B64:-}" ]; then
  echo "==> Using keystore from ANDROID_KEYSTORE_B64"
  printf '%s' "$ANDROID_KEYSTORE_B64" | base64 -d > "$KEYSTORE"
elif [ ! -f "$KEYSTORE" ]; then
  echo "==> Generating a new release keystore (first run)"
  keytool -genkeypair \
    -keystore "$KEYSTORE" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -dname "CN=Meera Foodi, OU=Merchant, O=Meera Foodi, L=Dhaka, C=BD"
fi

"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KS_PASS" \
  --key-pass "pass:$KS_PASS" \
  --out "$OUT" \
  "$BUILD/aligned.apk"
"$APKSIGNER" verify --print-certs "$OUT" | head -n 4

SIZE="$(stat -c%s "$OUT")"
echo "==> APK built: $OUT"
echo "==> APK size: $SIZE bytes ($(( SIZE / 1024 )) KB)"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "apk=$OUT"
    echo "size=$SIZE"
  } >> "$GITHUB_OUTPUT"
fi
