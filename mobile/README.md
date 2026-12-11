# HariOm Kirana customer app

Android customer client built with Expo Router. It uses the same authenticated API and database as the shop-owner website.

## Local setup

1. Set `EXPO_PUBLIC_API_URL` to the shared backend origin, including any API path prefix used by the deployment. The current Express app mounts the customer routes at `/` and payment routes at `/api/payments`.
2. Set `EXPO_PUBLIC_EAS_PROJECT_ID` after creating or selecting the Expo project. Push registration uses that project ID.
3. Run `npm install`, then `npx expo install --fix` after changing the Expo SDK.
4. Run `npm start` and open the app on a physical Android phone for microphone, notifications, and Razorpay testing.

Razorpay requires a native Android build; Expo Go does not include the gateway SDK. Use the `preview` EAS profile for an internal APK after Expo account credentials and the project ID are configured.

## Included customer flows

- Marathi-first sign in and open account registration
- Search, category browsing, stock state, product photos from the live catalog, and Marathi product names when supplied by the shop
- Speech search in Marathi
- Cart, Kashele delivery or store pickup, server-priced checkout, cash, UPI through Razorpay, and owner-approved Udhari
- Udhari request, due history, full or partial online repayment, and Udhari orders
- Order progression and Expo push token registration

The app deliberately reads the real product catalog. It does not seed example products, offers, prices, delivery slots, or inventory. Empty catalog and delivery configuration states are shown until the shop owner supplies those values.
