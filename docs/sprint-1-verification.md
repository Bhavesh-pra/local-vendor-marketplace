# Sprint 1 implementation and verification

Checkout was verified on 17 December 2026 against the disposable Supabase development project. On 18 December, the revised storefront again passed registered cart transfer and COD pickup checkout, reaching `/order-success/153`.

| Sprint | Implemented | Verification and remaining gate |
| --- | --- | --- |
| 1.1 Website UX | Responsive product detail, compact product cards, variant and quantity selection, guest basket, profile contact/address form, checkout address prefill, search/category loading and error states | Browser verified two cards at 390px, four at 1280px, and five at 1600px, with no horizontal grid overflow. Website lint and production build pass. Full English, Marathi and Hindi review on a real phone is pending. |
| 1.5 Checkout UX | Guest COD pickup and configured delivery, server price/stock/fee quote, order retry key; registered checkout uses server summary and profile prefill | Registered COD pickup reached `/order-success/152` in the browser. Guest delivery order `ORD-20261217-415945` saved the requested slot and matched its ₹161 quote (₹120 items + ₹41 delivery). A mismatched pincode returned HTTP 409. The original delivery settings were restored after the test. |
| 1.2 Mobile UX | Product detail, variants, category/search navigation, two-column image-first cards, account profile/address screen, checkout selection and error states | Built `output/HariOm-Sprint1-Android.apk` for ARM64 on 18 December. Verified its Android signature, embedded Expo bundle and matching source files, and checked the API at `10.199.145.87:3000`. Testing on an installed phone is pending. |
| 1.3 Product and variants | Active variants selected by ID on web/mobile, stock-aware quantity up to 99, backend product/variant ownership check | Final backend regression suite passed 110, failed 0, skipped 14. |
| 1.4 Carts and guests | Local guest baskets on web/mobile, account carts, guest-to-account transfer, guest checkout on both platforms | Browser transferred one pack of Basmati Rice into a newly registered account, cleared the guest basket, and completed pickup checkout. Mobile cart transfer still needs an installed device check. |

The Supabase catalog contains 30 test products with illustrative prices and stock for checkout testing. The signed test APK connects to the development backend over the local Wi-Fi network.

Delivery is disabled in the development project outside the test. The delivery test left the order and its inactive test area for reference. The Android build succeeded with short Windows project and cache paths. Android device verification and the full language review remain pending.
