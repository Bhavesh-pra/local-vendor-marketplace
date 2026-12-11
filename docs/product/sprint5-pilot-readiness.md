# Sprint 5: pilot readiness

## Product boundary

- The website is the shop-owner operations surface. The Expo Android app is the customer surface. Both use the same existing API and database.
- Customer registration remains open. Udhari is disabled until the owner approves that customer's request.
- The first service area is Kashele. Customers can choose configured local delivery or store pickup, and cash is collected at delivery or pickup. UPI uses the existing Razorpay integration when credentials are configured.
- Deployment and hosting selection are deferred until the website and app are deployable, as requested.

## Design source and data rules

The authoritative UI reference is the supplied [ShopCart Figma file](https://www.figma.com/design/HkjZcL53c6buhl7X8uSc0C/ShopCart-UI-Design?node-id=0-1). Its primary implementation targets are `3:2` Customer Storefront & Search, `3:233` Customer Cart & Checkout, and `3:427` Admin Operations (Desktop). Match the warm cream/terracotta and deep green palette, Instrument Sans/Alata/Spline Sans Mono typography, compact spacing, rounded controls, product-row geometry, and checkout/admin hierarchy. The supplied ZIP and [`../design/bazaar-pantry-reference/README.md`](../design/bazaar-pantry-reference/README.md) remain supporting references. Figma/ZIP sample customers, products, prices, coupon codes, inventory, delivery fees/runs, and ratings are mock data; never use them as live store values.

The Expo catalog asks the shared API for `storefront=kirana`; only products under active `kirana-*` categories are returned, and the result count follows the same filter. Category photos are taken from real active catalog product images. A category with no real image uses its icon until the owner supplies one. No stock, offer, price, delivery fee, delivery run, or Udhari balance is fabricated.

## Implemented Sprint 5 scope

- Expo Router customer app with Marathi default, English toggle, speech search, five tabs (Home, Categories, Cart, Udhari, Orders), category/product imagery from the live catalog, compact Figma-aligned grocery product rows, dynamic stock/rating/brand/price filters, cart quantity controls, and order status.
- Shared API authentication and session storage. Account registration is public; checkout collects customer phone and village/landmark.
- Figma-aligned delivery/pickup checkout with server-calculated totals, COD, Razorpay UPI only when configured, owner-approved Udhari, real coupon validation, save-for-later, and a sticky order action. Successful orders show Marathi confirmation and can use Expo push when the EAS project is configured.
- Owner admin dashboard with a shop-return link, order/fulfillment visibility, product Marathi names, and Udhari request review, customer search, due filters, full/partial payment recording, and WhatsApp reminders.
- Backend records Udhari orders in the same transaction as the order and writes corresponding ledger debit/credit entries. Udhari repayment initiation is bounded by current outstanding balance and verified server-side.
- The public web product card no longer presents generic discount/bestseller/new badges. Offers should be introduced only from real owner-managed offer data.

## Verification run

The following local checks passed after the current changes:

- `frontend`: `npm run build`
- `mobile`: `npm run export` (Android bundle; this does not produce an installable APK)
- `backend`: `npm run test:udhari`
- `backend`: `node --test tests/checkoutRegression.test.js`
- `backend`: `node --test tests/kiranaStorefront.test.js`
- `backend`: `npm run test:delivery`
- `backend`: `npm run test:notifications`
- `backend`: `node --test tests/razorpayIntegration.test.js`
- `backend`: the Razorpay integration suite now also verifies Udhari repayment balance limits, payment ownership/signature validation, single ledger credit, and idempotent repeat verification.
- `mobile`: `npm run export` after the storefront/checkout updates (Android JS bundle; not an installable APK).
- Backend syntax checks for the changed product, order, Udhari, payment, and Sprint 5 schema modules.

## Owner setup and acceptance gates

1. Add 30–50 real starter products with correct category, stock, unit/pack size, price, English/Marathi name, and real product image. Create/confirm the relevant category rows use the `kirana-` slug prefix.
2. Configure Kashele delivery area, supported pincode(s), fee, pickup instructions, available runs/cutoffs, COD, and store contact details. Checkout deliberately reads this data; it has no fallback delivery price or schedule.
3. Add Razorpay test credentials before testing UPI. Keep UPI unavailable until those credentials and webhook configuration are verified.
4. Connect an Expo EAS project and set `EXPO_PUBLIC_EAS_PROJECT_ID`; set `EXPO_PUBLIC_API_URL` to an API URL reachable from the test phone. Then build and install an internal APK. No account/project ID or Android SDK is configured in the current workspace, so an APK has not been produced.
5. On a physical Android phone, verify public registration/sign-in, product search (English and Marathi), category image/icon fallback, add/change/remove cart quantities, delivery versus pickup totals, cash COD/pickup, UPI test payment, approved and unapproved Udhari checkout, repayment, order status, and push opt-in.
6. Test failure recovery: unavailable API/no internet, wrong phone, empty catalog, out-of-stock product, closed delivery run, denied microphone/notification permissions, declined UPI, and duplicate checkout submission. Confirm totals and inventory do not change twice.
7. Observe 2–3 people who are not regular app users placing an atta-and-milk order on a phone without prompting. Record the screen and reproduction steps for each issue; fix the three highest-impact blockers and repeat.

## Still required before inviting pilot customers

- Real owner catalog, category/product images, and store details.
- Kashele delivery configuration and an agreed delivery operating process.
- Razorpay test credentials and test on a physical Android device.
- EAS account/project configuration to produce and distribute the APK.
- A short owner walkthrough and the observed non-technical user test above.

These are owner-provided operational inputs or physical-device checks; the software must not guess them.
