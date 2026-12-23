#!/usr/bin/env bash
# Linux and macOS: creates the one emulator Simulacrum copies every other phone from, and downloads Expo Go.
# Safe to run again. Windows: use setup-android.ps1.
set -euo pipefail
cd "$(dirname "$0")"
sdk=$([ "$(uname)" = Darwin ] && echo "$HOME/Library/Android/sdk" || echo "$HOME/Android/Sdk")
export ANDROID_HOME="${ANDROID_HOME:-$sdk}"
# avdmanager needs Java: Android Studio's own, or Homebrew's, is used when JAVA_HOME is not set.
if [ -z "${JAVA_HOME:-}" ]; then
  brew=$(brew --prefix openjdk@21 2>/dev/null || true)
  for java in "/Applications/Android Studio.app/Contents/jbr/Contents/Home" /opt/android-studio/jbr "$HOME/android-studio/jbr" \
      "$brew/libexec/openjdk.jdk/Contents/Home" "$brew/libexec"; do
    [ -x "$java/bin/java" ] && { export JAVA_HOME="$java"; break; }
  done
fi
tools="$ANDROID_HOME/cmdline-tools/latest/bin"
# Apple Silicon runs arm64 Android; Intel and AMD PCs run x86_64.
arch=$([ "$(uname -m)" = x86_64 ] && echo x86_64 || echo arm64-v8a)
image="system-images;android-36;google_apis;$arch"
[ -d "$ANDROID_HOME/system-images/android-36/google_apis/$arch" ] || yes | "$tools/sdkmanager" "$image"
"$ANDROID_HOME/emulator/emulator" -list-avds | grep -qx pixel_8 || echo no | "$tools/avdmanager" create avd -n pixel_8 -d pixel_8 -k "$image"
# Expo Go must match the apps' Expo SDK (58).
[ -s expo-go.apk ] || { curl -fL -o expo-go.part https://github.com/expo/expo-go-releases/releases/download/Expo-Go-58.0.7/Expo-Go-58.0.7.apk && mv expo-go.part expo-go.apk; }
