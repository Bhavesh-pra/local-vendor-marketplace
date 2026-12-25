# Storefront release checklist

## Policies and support

Review the shop address, phone, email, refund process, delivery options, data retention and deletion handling before publication. A deletion request goes to the shop for verification and manual handling. The page does not delete records automatically.

Edit frontend/src/policies.json and copy it to mobile/src/policies.json. Each language starts with a title followed by heading and paragraph pairs. Run `node --test tests/seo.test.mjs` from frontend to check the copies and public links.

After the website goes live, check these paths in a signed-out browser before submitting them to Google.

- /
- /privacy-policy
- /terms-and-conditions
- /cancellation-and-refund-policy
- /shipping-and-delivery-policy
- /account-deletion
- /contact-us

## Catalogue

The home shelves use in-stock items from the loaded catalogue. Products with a selling price below their reference price get priority. Otherwise the first shelf shows items under ₹50. Suggestions rotate across categories by rating. For new products, add the exact English name and Hindi translation to backend/services/hindiProducts.json. Unmapped names fall back to English.

Keep PUBLIC_COUPON_CODES empty to hide codes. To promote existing coupons, supply up to ten comma-separated codes matching the database. Check product restrictions, minimum spend and caps before listing a code. Cart validation decides eligibility.

## Android releases

1. Keep the package in.hariomkirana.customer and the existing release signing key. Increase both expo.version and expo.android.versionCode in mobile/app.json for the next signed APK. The published baseline is 1.0.6 with code 7.
2. Test installing the signed release over the previous signed version on a device. Check that login, language, shopping and orders still work. Leave Play Protect enabled. Stop on a harmful-app warning and investigate the package.
3. Check the APK version and signing certificate against the previous release. Compute its SHA-256 with Get-FileHash. Update the download redirect in frontend/vercel.json and any VITE_ANDROID_APK_URL override. Update version, versionCode and sha256 in frontend/public/android-release.json to match the same downloadable file.
4. Publish the manifest only when that APK is available. Check /android-update, /android-release.json and /downloads/hariom-kirana.apk together. Customers running 1.0.3 need to download the first update manually.
5. Later releases check the website at startup and on return to the foreground, at most hourly after a successful check. Later dismisses that version. Profile → Check for updates bypasses the dismissal. There is no background push or automatic installation.

