# Ghazala Transport V1.0.0 — isolated Android acceptance

The two TEST apps use separate IDs ending in .localtest, debug signing and the fixed local URL http://127.0.0.1:8005. They do not replace the existing apps or connect to staging. Do not use real customer data. APKs require USB debugging and ADB reverse; no firewall changes or LAN exposure are necessary.

## Build

Use GitHub Actions "Ghazala local acceptance APKs" on local-release-v1.0.0. Download and extract the artifact after the build succeeds. It contains two APKs, SHA256SUMS.txt and SOURCE-COMMIT.txt. Or with Java 17, Gradle 8.2.1 and Android SDK 34 locally, run from the checkout:

```powershell
gradle -p android-pos --no-daemon -PghazalaLocalTest=true :app:assembleDebug
gradle -p android-customer --no-daemon -PghazalaLocalTest=true :app:assembleDebug
```

## Install and test

Keep the test Python server running on 127.0.0.1:8005, using only its isolated database. Connect one Android device at a time with USB debugging enabled. Authorize the PC on that device and confirm adb devices shows exactly one authorized device. From the extracted artifact directory:

```powershell
adb devices
adb reverse tcp:8005 tcp:8005
adb install -r .\ghazala-pos-v1.0.0-test.apk
```

For the customer device, repeat adb reverse and install the customer APK instead:

```powershell
adb install -r .\ghazala-customer-v1.0.0-test.apk
```

Open the app labelled TEST. Confirm the test backend receives a synthetic record, login, create/track/print, logout, and POS native thermal printing. Keep the USB connected during this test. Reapply adb reverse after reconnecting. If signing conflict occurs, do not uninstall an existing operational app; verify the package ID first. Remove only the reverse mapping after tests if desired: adb reverse --remove tcp:8005.

These are debug test packages, not signed production packages. Domain, HTTPS, persistent storage, production signing and a separately verified backup remain prerequisites for public deployment.
