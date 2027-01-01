# Build the Play bundles on a Windows laptop

**Nothing below has been run on the laptop or anywhere else.** The signing rules were tested with a
small stand-in project; the apps themselves were not compiled, because the build machine has no
Android SDK. Stop at the first error and keep its text.

Run everything in PowerShell. Replace each `[[...]]`.

| What is built | Needs a key | Where it lands (inside the app's folder) |
|---|---|---|
| Debug APK, to try on a phone | No | `app\build\outputs\apk\debug\app-debug.apk` |
| Release bundle (AAB), for Play | Yes, the owner's own | `app\build\outputs\bundle\release\app-release.aab` |

Versions the projects name: Gradle 8.13 (comes by itself through `gradlew`), Android Gradle plugin
8.13.2, Kotlin 2.0.21, JDK 17 or newer, Android SDK platform 36.

**First round, no key needed:** steps 1 and 2, then `assembleDebug` in steps 5 and 6, then step 7a.
Everything else waits for the owner's keys.

## 1. One-time setup

First see what is there already. If all three answer `True`, go on to point 3.

```powershell
Test-Path "C:\Program Files\Android\Android Studio\jbr\bin\java.exe"
Test-Path "$env:LOCALAPPDATA\Android\Sdk\platforms\android-36"
Test-Path "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
```

1. Only if the first says `False`: install Android Studio from https://developer.android.com/studio (version 2025.1.3 or newer). It brings a JDK.
2. Only if one of the others says `False`: in Android Studio: More Actions > SDK Manager. Tick **Android 16 (API 36)**, and under SDK Tools
   **Android SDK Build-Tools** 35.0.0 and **Platform-Tools**. Press Apply and accept the licences.
3. Get the code, in a short path. Build from the branch in which all the work is joined (`w-join`), or from the production branch once that is merged:

```powershell
git clone --branch w-join https://github.com/promenix-softech/Law-Suit.git C:\dev\law-suit
```

## 2. In every new PowerShell window

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
& "$env:JAVA_HOME\bin\java.exe" -version
Test-Path "$env:ANDROID_HOME\platforms\android-36"
```

The first answers 17 or newer, the second `True`. The first Gradle run downloads Gradle 8.13 and
the libraries the projects name.

## 3. Create the signing keys (once, ever)

One upload key per app. keytool asks for a password (twice) and your name; type them there, never in the command.

```powershell
New-Item -ItemType Directory -Force C:\keys
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -v -storetype PKCS12 -keystore C:\keys\civilsuits-upload.jks -alias civilsuits-upload -keyalg RSA -keysize 4096 -validity 10000
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -v -storetype PKCS12 -keystore C:\keys\civilsuits-field-upload.jks -alias civilsuits-field-upload -keyalg RSA -keysize 4096 -validity 10000
```

Do not run these again: a second key does not match the first, and Play refuses the upload.

Create `C:\keys\civilsuits.properties` in Notepad (forward slashes; both passwords are the same one):

```properties
storeFile=C:/keys/civilsuits-upload.jks
storePassword=[[password]]
keyAlias=civilsuits-upload
keyPassword=[[password]]
```

And `C:\keys\civilsuits-field.properties`:

```properties
storeFile=C:/keys/civilsuits-field-upload.jks
storePassword=[[password]]
keyAlias=civilsuits-field-upload
keyPassword=[[password]]
```

## 4. Where the keys live

- In `C:\keys` only, outside the code folder. The build refuses a key inside the repository.
- The `.properties` files hold passwords in plain text: keep the drive encrypted (BitLocker) and do
  not put `C:\keys` in a shared folder.
- Back up both `.jks` files in two places, for example an encrypted USB drive and the firm's
  password manager. Keep the passwords in the password manager, apart from the files.
- Never send a key or password by mail or chat, and never commit one.
- With Play App Signing, Google holds the final app signing key. A lost upload key can then be reset
  by asking in Play Console, but that takes time.

## 5. Civil Suits (website app)

```powershell
cd C:\dev\law-suit\apps\android
.\gradlew.bat assembleDebug
$env:CIVILSUITS_KEYSTORE_PROPERTIES = "C:\keys\civilsuits.properties"
.\gradlew.bat bundleRelease
```

Upload file: `app\build\outputs\bundle\release\app-release.aab`

## 6. Civil Suits Field

```powershell
cd C:\dev\law-suit\apps\field-android
.\gradlew.bat assembleDebug
$env:FIELD_KEYSTORE_PROPERTIES = "C:\keys\civilsuits-field.properties"
.\gradlew.bat bundleRelease "-PfieldPrivacyPolicyUrl=[[https address of the policy page]]"
```

Upload file: `app\build\outputs\bundle\release\app-release.aab`

For a production database instead of the demo one, add
`"-PfieldSupabaseUrl=[[project URL]]" "-PfieldSupabaseKey=[[publishable key]]"`. Use only the
publishable key, never a secret or service key: whatever goes in here is readable in the app.

## 7a. Check the debug builds (no key)

Turn on USB debugging on a phone, connect it, and run in each app's folder:

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" devices
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk
```

- Website app: it opens the live website's login page. An address bar on top is expected until the
  website link file is in place (`README.md`).
- Field app: sign in as a demo field user, open a task, take a photo, turn the phone, go back, sign
  out. It talks to the demo database, so use the demo accounts only.

A debug APK is for trying out only; Play does not take it.

## 7b. Check before uploading (needs the keys)

Signature (run in the app's folder; expect `jar verified` and your own name, not `Android Debug`):

```powershell
& "$env:JAVA_HOME\bin\jarsigner.exe" -verify -verbose -certs app\build\outputs\bundle\release\app-release.aab | Select-String "CN=", "jar verified" | Select-Object -Last 3
```

16 KB pages (field app): build the release APK with the key set, then look for `Verification successful` at the end.

```powershell
.\gradlew.bat assembleRelease   # without a key this falls back to the debug key: never upload that
& "$env:ANDROID_HOME\build-tools\35.0.0\zipalign.exe" -v -c -P 16 4 app\build\outputs\apk\release\app-release.apk
```

This checks the packing only. Also open the APK in Android Studio (Build > Analyze APK), open `lib`,
and see that no library has a 16 KB alignment warning. If one has, the Compose version
(`compose-bom` in `app/build.gradle.kts`) needs an update first.

Try on a phone with USB debugging on:

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" install -r app\build\outputs\apk\release\app-release.apk
```

Use a real phone, or an emulator image marked "Google Play". The field app counts other emulator images as rooted and will not open.

## 8. Every later release

Raise `versionCode` and `versionName` in the app's `version.properties`, commit, and build again.

## If it stops

| Message | Meaning |
|---|---|
| `No release signing key was given` | The `..._KEYSTORE_PROPERTIES` line was not run in this window |
| `Release signing is set up incompletely` | The lines below it say what is missing |
| `SDK location not found` | Run step 2 again |
| `keystore password was incorrect` | The password in the `.properties` file does not match the key |
