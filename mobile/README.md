# HariOm Kirana customer app

Android and iPhone customer client built with Expo Router. It uses the same authenticated API and database as the shop-owner website.

## Local setup

1. Set `EXPO_PUBLIC_API_URL` to the shared backend origin, including any API path prefix used by the deployment. The current Express app mounts the customer routes at `/` and payment routes at `/api/payments`.
2. Leave `EXPO_PUBLIC_EAS_PROJECT_ID` unset to use the linked project in `app.json`.
3. Run `npm install`, then `npx expo install --fix` after changing the Expo SDK.
4. Run `npm start` and open the app on a physical Android phone for microphone, notifications, and Razorpay testing.

Razorpay requires a native Android build because Expo Go does not include the gateway SDK.

## Android releases

The app is linked to [@bhaveshprajapatis-team/hariom-kirana](https://expo.dev/accounts/bhaveshprajapatis-team/projects/hariom-kirana). From `mobile`, run `npx eas-cli@latest project:info` to confirm the account and project. Use the existing Expo-managed signing key for `in.hariomkirana.customer` so installed release builds can receive updates.

Run `npx eas-cli@latest build --platform android --profile release-apk` for a signed, directly installable APK. Use the `production` profile for a Play Store bundle. Both profiles use the live API. Increment the Android version code before publishing an update. A device with the previous debug-signed app may require uninstalling that test app first, which removes local app data.

## iPhone builds

The iPhone bundle identifier is `in.hariomkirana.customer`. Run the following from `mobile` after signing in to the linked Expo team.

- Use `npx eas-cli@latest build --platform ios --profile ios-simulator` for the Xcode Simulator on a Mac. This build cannot be installed on an iPhone.
- Use `npx eas-cli@latest build --platform ios --profile ios-testflight` for a signed distribution build. Confirm the Apple Developer team, bundle identifier, signing credentials and App Store Connect app first. Increase `ios.buildNumber` for each subsequent upload of the same version. The build command does not submit to Apple.
- Review Apple's encryption declaration in App Store Connect before distributing through TestFlight. Verify microphone permissions, notifications, sign-in, checkout and session persistence on an iPhone.

For immediate access, open [the storefront](https://hariom-kirana.vercel.app) in Safari and choose **Share → Add to Home Screen → Open as Web App → Add**. The website needs an internet connection for shopping.

## Included customer flows

- Marathi-first sign in and open account registration
- Search, category browsing, stock state, product photos from the live catalog, and Marathi product names when supplied by the shop
- Speech search in Marathi
- Cart, Kashele delivery or store pickup, server-priced checkout, cash, UPI through Razorpay, and owner-approved Udhari
- Udhari request, due history, full or partial online repayment, and Udhari orders
- Order progression and Expo push token registration

The app deliberately reads the real product catalog. It does not seed example products, offers, prices, delivery slots, or inventory. Empty catalog and delivery configuration states are shown until the shop owner supplies those values.
