# Android app

A Trusted Web Activity: Chrome runs the live site full screen, so every web update is in the app at
once and the APK only needs rebuilding to change its name or icon.

Build: `WX_KEYSTORE=/path/wx.keystore WX_STOREPASS=... gradle -p android assembleRelease`
The signing key is kept in the private Supabase bucket `vault` (never in this public repo). Its
fingerprint is in `public/.well-known/assetlinks.json`; a new key means updating that file too.
