# Windows: creates the one emulator Simulacrum copies every other phone from, and downloads Expo Go.
# Safe to run again. Run in PowerShell: .\setup-android.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
# avdmanager needs Java: Android Studio's own is used when JAVA_HOME is not set.
$jbr = "$env:ProgramFiles\Android\Android Studio\jbr"
if (-not $env:JAVA_HOME -and (Test-Path $jbr)) { $env:JAVA_HOME = $jbr }
$tools = "$env:ANDROID_HOME\cmdline-tools\latest\bin"
$image = 'system-images;android-36;google_apis;x86_64'
if (-not (Test-Path "$env:ANDROID_HOME\system-images\android-36\google_apis\x86_64")) { & "$tools\sdkmanager.bat" $image }
if (-not ((& "$env:ANDROID_HOME\emulator\emulator.exe" -list-avds) -contains 'pixel_8')) {
  'no' | & "$tools\avdmanager.bat" create avd -n pixel_8 -d pixel_8 -k $image
}
# Expo Go must match the apps' Expo SDK (58).
if (-not (Test-Path expo-go.apk)) {
  Invoke-WebRequest 'https://github.com/expo/expo-go-releases/releases/download/Expo-Go-58.0.7/Expo-Go-58.0.7.apk' -OutFile expo-go.part
  Move-Item expo-go.part expo-go.apk
}
