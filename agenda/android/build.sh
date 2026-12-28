#!/usr/bin/env bash
# Crea il progetto Android con i file web dell'agenda (dalla cartella superiore).
set -euo pipefail
cd "$(dirname "$0")"
rm -rf www android && mkdir -p www/vendor
cp ../*.html ../*.js ../*.css ../manifest.json www/ && cp -r ../icons ../fonts www/
cp ../vendor/* www/vendor/
rm www/sw.js
cp node_modules/@capacitor/core/dist/index.js www/vendor/capacitor-core.js
npx cap add android
cp -r res/. android/app/src/main/res/
# Barre di sistema scure con icone chiare, anche se il telefono è in modalità chiara.
T=android/app/src/main/res/values/styles.xml
sed -i 's#Theme.AppCompat.DayNight.NoActionBar#Theme.AppCompat.NoActionBar#' "$T"
sed -i '/<style name="AppTheme.NoActionBar/a\        <item name="android:statusBarColor">@color/agenda_night</item>\n        <item name="android:navigationBarColor">@color/agenda_night</item>\n        <item name="android:windowLightStatusBar">false</item>' "$T"
sed -i '/<style name="AppTheme.NoActionBar" /a\        <item name="android:windowBackground">@color/agenda_night</item>' "$T"
M=android/app/src/main/AndroidManifest.xml
grep -q 'READ_CALENDAR' "$M" || sed -i 's#</manifest>#    <uses-permission android:name="android.permission.READ_CALENDAR" />\n</manifest>#' "$M"
grep -q 'POST_NOTIFICATIONS' "$M" || sed -i 's#</manifest>#    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n</manifest>#' "$M"
sed -i "s/versionCode 1$/versionCode ${BUILD:-1}/; s/versionName \"1.0\"/versionName \"1.0.${BUILD:-1}\"/" android/app/build.gradle
grep -q 'android.permission.VIBRATE' "$M" || sed -i 's#</manifest>#    <uses-permission android:name="android.permission.VIBRATE" />\n</manifest>#' "$M"
npx cap sync android
