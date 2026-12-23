#!/usr/bin/env bash
# Creates the one emulator the portal copies every other phone from, and downloads Expo Go. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-$(brew --prefix openjdk@21)/libexec}"
"$ANDROID_HOME/emulator/emulator" -list-avds | grep -qx pixel_8 || echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd \
  -n pixel_8 -d pixel_8 -k 'system-images;android-36;google_apis;x86_64'
# Expo Go must match the apps' Expo SDK (58).
[ -s expo-go.apk ] || { curl -fL -o expo-go.part https://github.com/expo/expo-go-releases/releases/download/Expo-Go-58.0.7/Expo-Go-58.0.7.apk && mv expo-go.part expo-go.apk; }
