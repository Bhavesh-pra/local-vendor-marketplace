# HariOm Kirana Store — Final QA, Responsive & Security Audit Report

**Date:** 2026-12-19  
**Scope:** Web storefront + admin dashboard (desktop & web-mobile), Expo mobile app (static/export), Express backend security, build/CI config, and latency.  
**Mode:** Read-only against live backend/frontend (`http://localhost:3000`, `http://localhost:5173`). No production data was written; all non-GET browser requests were aborted at the network layer.

---

## 1. Executive summary

| Area | Result | Headline |
| --- | --- | --- |
| Automated tests / builds | **Pass** | Backend `110 pass / 0 fail / 14 skip`; `frontend npm run lint` clean + build OK; `test:media` 2/2 (web) and 2/2 (mobile); `expo export --platform android` OK; `expo-doctor` 19/20 |
| Web responsive sweep | **Mostly stable, 3 real layout breaks** | 36 routes × 5 viewports (159 jobs): no document-level horizontal overflow, **but `overflow-x: clip` masks a real 42px checkout clipping at 320px** and the admin products table overlaps name/category text |
| Web-mobile usability | **Needs work** | Muted-text contrast (4.25:1 max), sub-11px text (120 instances at 10px on admin products), many sub-44px targets |
| Expo mobile (static/export) | **Builds, several defects** | Cart shows no product photos, push never registers with current config, release cleartext/disabled-projectId/signing problems, partial i18n, safe-area gaps |
| Security | **Solid base, 4 findings** | Bad CORS origin → HTTP 500, auth enumeration (deactivated + timing), localStorage tokens + `'unsafe-inline'` CSP, weak register password policy |
| Dependencies | **1 moderate (backend), 7 moderate (mobile), 0 (frontend)** | `semver` ReDoS (backend, fixable with `npm audit fix`) |
| Latency | **Poor in several flows** | Cart 9.7–24s, Checkout 10–13s, Admin customer detail 14–19s, Product detail 7.9–14.9s, Admin analytics 10–13.8s (dev measurement) |

**Severity totals:** 7 High · 2 Medium-High · 15 Medium · 6 Low · 1 Info.

### Top blockers (fix first)

1. **WEB-01 / WEB-02** — Checkout form clipped by 42px at 320px (2px at 360px) and admin product table columns overlapping on mobile.
2. **WEB-03 / MOB-01** — Cart product images missing (dark "No image" SVG on web, generic basket icon on mobile) because `/cart-items/:cart_id` returns empty `image_url` and web enrichment only fetches the first 10 products.
3. **OPS-01** — CI frontend build has no `VITE_API_BASE_URL`; current local build embeds `http://localhost:3000`.
4. **OPS-02 / MOB-02** — Expo SDK package version drift; release APK + local `.env` (`http://…`) is blocked by Android cleartext policy; release signed with debug key.
5. **SEC-01 / SEC-02** — CORS rejections surface as 500; deactivated-account login reveals account existence.

---

## 2. Verification matrix (commands & results)

| Check | Command / Method | Result |
| --- | --- | --- |
| Backend unit/integration suite | `npm test` (`backend/`) | **110 pass, 0 fail, 14 skip** |
| Backend prod dependency audit | `npm audit --omit=dev` | **1 moderate** — `semver` ReDoS (GHSA-rfgr-cjwv-66j6), fix via `npm audit fix` |
| Frontend lint | `npm run lint` | **Clean** |
| Frontend build | `npm run build` | **Success** |
| Frontend media tests | `npm run test:media` | **2/2 pass** |
| Frontend audit | `npm audit` | **0 vulnerabilities** |
| Mobile media tests | `npm run test:media` | **2/2 pass** |
| Mobile Expo export | `npx expo export --platform android` | **Success** (Hermes entry ~3.5 MB + `metadata.json`) |
| Mobile doctor | `npx expo-doctor` | **19/20 pass** — 1 version-alignment check fails (see OPS-02) |
| Mobile audit | `npm audit` | **7 moderate** (lucide-react-native→react-native-svg, minimatch, semver) |
| Web responsive sweep | Playwright Chromium, 159 jobs: 36 routes × {320, 360, 390, 768, 1440} (360 partial 15 routes) | No raw horizontal overflow; 0 unexpected console errors (only expected 404s on `product-missing`); 0 broken `<img>` at sweep time; details below |
| Targeted probes | Playwright `probe3.json` / `probe4.json` + live GET timings | Checkout widths, cart network waterfall, admin table geometry, drawers, login toggle, contrast |
| Encoding scan | Node UTF-8 check of `backend/`, `frontend/`, `mobile/`, `docs/`, `.github/` | **0 U+FFFD**, valid Devanagari in mobile source |
| Static scans | `eval`/`new Function`/`innerHTML`/`dangerouslySetInnerHTML`/`document.write`, `transition: all`, `vw`, external link `rel`, CSS font sizes | No dangerous sinks; 0 `transition: all`; 0 `vw`; 129 CSS files; 26 declarations `<11px`; 111 `!important`; external links have `rel="noreferrer"` |

**Responsive sweep environment:** local Vite dev server + local backend + remote Supabase. No horizontal overflow was reported at document level on any route/viewport, but `html, body, #root` use `overflow-x: clip` (`frontend/src/styles/reset.css:24,29,34`; `frontend/src/components/layout/PageLayout/index.css:5`), which hides real overflow — see WEB-01.

---

## 3. Web (desktop + web-mobile) findings

### WEB-01 — Checkout form clipped off-screen at 320px (and 2px at 360px) · **High**
- **Location:** `frontend/src/pages/Checkout/index.css:154-165` (`.checkout-page__content` grid `1fr`; `.checkout-page__form-wrap` flex, no `min-width: 0`), `frontend/src/pages/Checkout/components/CheckoutCustomerForm.css:7-19` (`fieldset.checkout-customer-form__section`, no `min-width: 0`), masked by `frontend/src/styles/reset.css:24,29,34`.
- **Reason:** The form wrapper is a grid item in a `1fr` track (implicit `minmax(auto, 1fr)`) and `<fieldset>` keeps its UA `min-inline-size: min-content`. The form's minimum content width is 346px, so at 320px the content column expands beyond the 288px content area.
- **Measured (probe3):**
  - **320px:** `main`/`.checkout-page`/`.checkout-page__content` scrollWidth **362 vs 320**; `.checkout-page__form-wrap` and all 3 fieldsets are **346px wide** (x=16 → x=362) while the content area is 288px → **42px clipped** at the right edge. First input runs x=41 → 337 (17px off-screen).
  - **360px:** scrollWidth 362 vs 360 → 2px clip.
  - **390px:** fits (fieldsets 358px).
- **Impact:** Customer information, fulfillment choice, and notes cards/inputs are cut off on 320–360px phones; document overflow is hidden by the root `overflow-x: clip`, so automated scrollWidth checks miss it.
- **Fix:** `grid-template-columns: minmax(0, 1fr)` on `.checkout-page__content`, `min-width: 0` on `.checkout-page__form-wrap` and `.checkout-customer-form__section`, and remove `overflow-x: clip` after fixing root causes.

### WEB-02 — Admin products mobile table columns overlap + horizontal scroll · **High**
- **Location:** `frontend/src/pages/Admin/AdminLayout/index.css:791-804` (mobile `.ap-table { min-width: 560px }`, `th, td { white-space: nowrap; padding: 8px 10px }`, `.ap-table-wrap { overflow-x: auto }`), `frontend/src/pages/Admin/Products/ProductList/index.css:81-114` (10px SKU/per-unit text), markup `frontend/src/pages/Admin/Products/ProductList/index.jsx:202-242`.
- **Reason:** 7 columns are forced into a 768px-wide table inside a 266px (320px viewport) / 336px (390px viewport) scroll wrapper, and the first cell's content overflows its own cell box.
- **Measured (probe3):**
  - w320: wrapper width **266px**, scrollWidth **768px**, table **768px** wide; w390: wrapper **336px**, scrollWidth **768px**.
  - Header widths: Product 172, Category 143, Variants 88, Price 74, Total Stock 101, Status 83, Actions 108.
  - First `td` clientWidth 172 vs scrollWidth **222** (w320) → long names ("Neem & Tulsi Bath Soap / कडुनिंब आणि तुळस साबण") visually collide with the Category cell text "Bath & Personal Care". Row height 129px.
  - 120 elements rendered at **10px** (`SKU …`, "per pack", "Healthy" badges); 95/97 interactive elements <44px.
- **Impact:** Unreadable product rows, overlap of product/category text, and users must horizontally scroll a 768px table inside a 266px area on phones.
- **Fix:** At ≤767px render products as stacked cards (or at least make the table `min-width: 0` with wrapping names, hide low-priority columns, and move row actions into a menu); raise SKU/meta text to ≥12px.

### WEB-03 — Cart items show dark "No image" placeholders (7 of 10) · **High**
- **Location:** `frontend/src/pages/Cart/index.jsx:157` (`getProducts()` without limit), `:169-181` (`image_url: prod?.image_url || item.image_url`), `backend/controllers/productController.js:436` (`limit = 10` default), `frontend/src/components/ui/ImageWithFallback/index.jsx:11,21` (inline SVG with `fill='%231e2230'`).
- **Reason:** Live `GET /cart-items/78` returns 10 items, **all with `image_url: ""`**. The cart tries to enrich from `GET /products/`, which returns only the default first 10 of 30 products. Seven cart product IDs (10012, 10013, 10014, 10015, 10021, 10022, 10023) are not in that page, so `image_url` stays empty and `ImageWithFallback` renders the off-brand dark-navy "No image" SVG. The 3 found products (10001, 10025, 10011) load Supabase image URLs (HTTP 200).
- **Measured (probe3, w390):** 10 images, **5 still not loaded after ~6s**, 3 already on the `data:image/svg+xml` placeholder (e.g. जिरे, गरम मसाला). Screenshots show dark placeholder tiles.
- **Impact:** Majority of the cart shows "No image" tiles instead of groceries; customer trust/checkout conversion hit.
- **Fix:** Return product name + `image_url` directly from the cart-items endpoint (preferred; also fixes MOB-01), or request the catalog with the needed IDs/`limit=100`. Replace the placeholder with a brand-consistent neutral tile.

### WEB-04 — Cart shows `₹0.00` while loading and fires duplicate requests · **Medium-High**
- **Location:** `frontend/src/pages/Cart/index.jsx:117-133,135-197,398`, `frontend/src/pages/Cart/components/StickyCheckoutBar.jsx:16` (`formatCurrency(total || 0)`), `frontend/src/pages/Cart/components/CartSummary/index.jsx:160` (`formatCurrency(total)`).
- **Reason:** Summary defaults to zeros while `/cart/summary` is in flight and the UI renders it as a real value; multiple effects re-trigger on `cartId`/`items`/`appliedCouponCode` changes and double-fetch.
- **Measured (probe3, w390):**
  - Cards visible at **2.9s**; sticky total stayed `₹0.00` + disabled button until **4.0s**, then `₹351.00`. During that window the summary card shows "अंदाजित कर ₹0.00" too.
  - Waterfall: `/store/profile` 1.35s → `/carts/` 1.74s → `/cart-items/78` 2.29s → `/products/` 2.45s → `/cart/summary` 3.11–3.92s.
  - Duplicate calls observed: `/carts/` ×2, `/cart-items/78` ×3, `/products/` ×3, `/cart/summary` ×3.
  - Sweep load: cart-customer 9.7s (w390), 14.5s re-run (w390), 8.0s (w360), **24.1s (w320)**.
- **Impact:** Users briefly see a free/zero order total and a disabled checkout CTA after items appear; wasted requests on a slow connection.
- **Fix:** Render skeleton/`—` instead of `₹0.00` while `summaryLoading`; pass `summaryLoading` into `StickyCheckoutBar`/`CartSummary`; dedupe requests (single cart bootstrap call, `AbortController`, stable effect deps, parallelize independent calls).

### WEB-05 — Checkout header squeezed at 320px · **Medium**
- **Location:** `frontend/src/pages/Checkout/index.css:86-133` (`.checkout-page__header` flex with `flex-wrap: wrap`, 32px title at `:99-105`; back link styled as plain link `:119-133`, mobile padding `:289-291`).
- **Reason:** Header left and right share one row (288px available at 320px): back link 141px + gap 16px leaves only 131px for title/subtitle.
- **Measured (probe3):** w320 `.checkout-page__header-left` **131px** wide (title 131×80 → 2 lines; subtitle 131×84 → 4 lines) beside 141×41 back link; w360 171px; w390 201px. Back-link height 41px (<44px target).
- **Impact:** Cramped two-column header and tall wrapped title on the smallest phones.
- **Fix:** Stack title above the back link below ~420px (or make back link a 44px icon button) and reduce title size on mobile.

### WEB-06 — Checkout fieldset legends collide with card top border · **Medium**
- **Location:** `frontend/src/pages/Checkout/components/CheckoutCustomerForm.css:7-45` (`.checkout-customer-form__section` border/radius/padding; `.checkout-customer-form__section-header { display:flex; border-bottom; padding-bottom }`; `.checkout-customer-form__section-title { width:100% }`), markup `frontend/src/pages/Checkout/components/CheckoutCustomerForm.jsx:30,39,56,76`.
- **Reason:** Legends are styled as full-width flex headers inside a bordered `<fieldset>`, so the legend is drawn across/over the card's rounded top border line.
- **Measured (probe3):** Legend top equals fieldset top at every breakpoint (e.g. w320 `legend` y=462 vs fieldset y=462; w390 y=420). Visible collision for "ग्राहकाची माहिती", "ऑर्डर कशी हवी?", "ऑर्डरबद्दल टीप (ऐच्छिक)". Confirmed in screenshots `checkout-full-320.png`, `checkout-full-390.png`, `co-320.png`.
- **Impact:** Visual glitch on the primary conversion form at all widths; looks unfinished.
- **Fix:** Replace `<legend>` headers with `<div>` + `aria-labelledby`/`role="group"`, or float/position the legend with matching background and offset.

### WEB-07 — Muted text fails WCAG AA contrast across customer & admin screens · **Medium**
- **Location:** `frontend/src/styles/variables.css:15,30` (`--color-brand-secondary: #4E8B62`, `--color-text-muted: #747D76`); admin override `frontend/src/pages/Admin/AdminLayout/index.css:398,417-418,429-430,434`; login link `frontend/src/components/PhoneSignIn.css:12`.
- **Reason:** `#747D76` on the three surface colors never reaches 4.5:1 for normal text; `#4E8B62` on the canvas fails too.
- **Measured (probe4, computed color/background):**
  - `#747D76` on `#FFFFFF` = **4.25:1**; on `#F8F8F2` (canvas) = **3.99:1**; on `#F0F5E9` (mint) = **3.84:1**.
  - `#4E8B62` on `#F8F8F2` = **3.79:1** (`.login-page__link`, 16px).
  - Affected elements found at w390: login subtitle + footer tagline/links/copy (12–14px), cart breadcrumbs/subtitle/continue link (13–14px), cart variant label, sticky total label (12px), home village strip (11px), product secondary name (12px), admin header role (11px), `.ap-subtitle`, product count, table `th` on mint (12px), `product-list__meta`, checkout stepper labels, subtitle, back link, helper notes, 10px mobile sticky label.
  - Note: automated pass also flagged gradient-backed buttons (e.g. sticky CTA) as 1:1; those were reviewed manually and excluded as false positives (background is a gradient image).
- **Impact:** Small helper/legal/label text is hard to read, especially Marathi Devanagari at 10–12px on low-DPI screens; WCAG 2.1 AA failure (SC 1.4.3).
- **Fix:** Darken muted token to ~`#5F6861` (≥4.5:1 on canvas, white, mint) and use a darker secondary green (~`#2F6B49`) for text links; never use brand-secondary on mint for body text.

### WEB-08 — Sub-11px typography, including 120 elements at 10px on admin products · **Medium**
- **Location:** `frontend/src/pages/Admin/Products/ProductList/index.css:97,112` (10px SKU & price sub-label); `frontend/src/pages/Checkout/index.css:218-224` (`.checkout-page__mobile-sticky-label` 10px); `frontend/src/pages/OrderDetails/components/OrderItemsList.css:101-103` (`font-size: 6px` divider); 26 declarations `<11px` across 129 CSS files (incl. 9px in Inventory/ProductWizard, 10px admin labels).
- **Measured (sweep):** `tinyText` count per route at w390: `admin-products` **120**, `admin-dashboard` **20**, `checkout-customer` 1 (samples confirm `span.product-list__sku` at 10px, `small` 10px, badge 10px).
- **Impact:** Devanagari matras and SKUs become barely legible; 6px divider is effectively invisible.
- **Fix:** Set a 12px floor token for administrative meta/SKU text and badges; 13–14px for sticky labels; use an SVG icon instead of the 6px divider glyph.

### WEB-09 — Touch targets below 44px (13 below 24px on cart) · **Medium**
- **Location examples:** `frontend/src/pages/Admin/AdminLayout/index.css:818-821` (`.al-nav__item` padding 8px 10px → 38px tall); admin controls `.ap-btn` 33px tall / `.ap-select` 26px tall (sweep samples); `frontend/src/pages/Cart/index.css` breadcrumb/continue links ~20px tall; `frontend/src/pages/Profile/index.css` save-contact button 24px tall; header `.al-shop-link` 40–41px; `Checkout/index.css:289-291` back link 41px. Note `.btn` itself has `min-height: 48px` (`Button/index.css`) but many controls bypass `.btn`.
- **Measured (sweep, w390 / w320):**

  | Route | <44px / total (w390) | <24px |
  | --- | --- | --- |
  | admin-products | 95 / 97 | 0 |
  | admin-customers | 19 / 21 | 0 |
  | cart-customer | 16 / 59 (w320) | **13** (breadcrumbs 20px, continue link 21px, name links 21px, small steppers) |
  | admin-product-create | 16 / 21 | 0 |
  | admin-product-edit | 13 / 18 | 0 |
  | admin-dashboard | 10 / 16 | 2 |
  | admin-orders | 10 / 25 | 0 |
  | admin-delivery | 11 / 13 | 0 |
  | admin-settings | 9 / 15 | 0 |
  | profile-customer | 7 / 37 | 0 |
  | admin-udhari | 7 / 9 | 0 |

- **Impact:** Mis-taps on mobile web, especially cart quantity/remove, admin row actions and filters; fails WCAG 2.5.8 (24px minimum) for the cart links and best-practice 44px.
- **Fix:** Global min-height 44px for interactive elements at ≤768px (selects, ghost/icon buttons, text links, nav items, breadcrumbs); 24px absolute minimum with adequate spacing.

### WEB-10 — Home mobile drawer lacks dialog semantics · **Low**
- **Location:** Home header drawer (`nav.header__drawer.header__drawer--open`), measured in probe3.
- **Evidence:** Opens at x=90–390 (300px wide at w390), links 44px tall, body `overflow: hidden`, focus moves to the 44px close button (`aria-label="मेनू बंद करा"`), close button present. Element is a `<nav>` with **no `role="dialog"`, no `aria-modal`, no accessible label**; hamburger `aria-expanded` state not verified; focus trap / Escape / focus-return not verified.
- **Impact:** Screen-reader users are not told a modal menu opened, and background content may remain reachable.
- **Fix:** Add `role="dialog" aria-modal="true" aria-label="मुख्य मेनू"`, `aria-expanded`/`aria-controls` on the trigger, Escape-to-close, focus trap and focus return.

### WEB-11 — Login validation keeps focus on submit button · **Low**
- **Location:** Login form (`frontend/src/pages/Login/`), measured in probe3/probe4.
- **Evidence (positive):** Empty submit produces `role="alert"` messages ("ईमेल पत्ता टाका.", "पासवर्ड टाका."), inputs get `aria-invalid="true"` + `aria-describedby` (`email-error`, `password-error`). **Negative:** `document.activeElement` stays the submit `<button>` instead of moving to `#email`.
- **Password toggle (verified working):** `button.login-page__password-toggle` 44×44, `aria-label="पासवर्ड दाखवा"` → after click input type `password` → `text`, `aria-pressed="true"`, label becomes "पासवर्ड लपवा".
- **Fix:** On failed submit focus the first invalid field.

### WEB-12 — Admin sidebar: good drawer behaviour, missing dialog role, 38px rows · **Low**
- **Location:** `frontend/src/pages/Admin/AdminLayout/index.jsx:97-137,174-187,200-222`; `frontend/src/pages/Admin/AdminLayout/index.css:758-770` (fixed 260px sidebar, `visibility: hidden` when closed), `:818-821` (38px nav items).
- **Evidence (probe4, `/admin`):** Open state `.al-sidebar.al-sidebar--open`, x=0–260, z-index 300, overlay present, focus moved to `a.al-nav__item`, `nav[aria-label="Admin navigation"]` present; Escape handler, focus trap and focus restore are implemented; closed sidebar has `visibility: hidden`. Missing `role="dialog"`/`aria-modal` (it is an `<aside>`); nav links measured 243×38px (<44px). Topbar "Open shop" at w320 wraps to 2 lines in an 85×41 button.
- **Fix:** Add dialog semantics when open on ≤992px and 44px rows.

---

## 4. Expo mobile app findings

> Mobile runtime was **not** executed (no emulator; `react-native-web` absent). All mobile findings are from source review, live API read-only responses, `expo export`, `expo-doctor` and config/manifest inspection.

### MOB-01 — Mobile cart never shows product images · **High**
- **Location:** `mobile/app/(tabs)/cart.jsx:154` (`item.image_url ? <Image …> : <View><Ionicons name="basket-outline" …/></View>`).
- **Reason:** The cart renders a photo only when the cart-items API supplies `image_url`, but live `GET /cart-items/78` returns `image_url: ""` for all 10 rows, and unlike web the mobile cart does not merge a product catalog.
- **Impact:** Every row in the signed-in cart falls back to the same generic basket icon; no visual confirmation of what is being bought. (Guest basket rows in `mobile/src/components/GuestBasket.jsx:97-99` are text-only by design.)
- **Fix:** Include `image_url`/`product_name_mr` in `/cart-items` response; add an `onError` fallback on the `<Image>`.

### MOB-02 — Local `.env` uses cleartext HTTP; release build blocks cleartext; broad manifest permissions · **High**
- **Location:** `mobile/.env` (`EXPO_PUBLIC_API_URL=http://192.168.0.119:3000` — non-secret value quoted for diagnosis), `mobile/android/app/src/main/AndroidManifest.xml:2-7,21` (permissions INTERNET, READ/WRITE_EXTERNAL_STORAGE maxSdk 32, RECORD_AUDIO, **SYSTEM_ALERT_WINDOW**, VIBRATE; no `usesCleartextTraffic`/network security config), debug overlays `mobile/android/app/src/debug/AndroidManifest.xml` & `debugOptimized/AndroidManifest.xml` (`usesCleartextTraffic="true"`, `SYSTEM_ALERT_WINDOW`).
- **Reason:** Debug variants allow cleartext, but the **main/release manifest does not**; Android 9+ blocks HTTP by default. A release/preview APK built with the checked-out `.env` would fail all API calls. CI `mobile-apk.yml:51` supplies an HTTPS fallback (`https://api.hariomkirana.in`), so CI is safe only while that var remains https.
- **Also:** `SYSTEM_ALERT_WINDOW` ("display over other apps") in the main manifest is not needed by any storefront feature found and is a sensitive Play Store permission; legacy storage permissions and RECORD_AUDIO are declared for voice search.
- **Impact:** Local/release networking can break depending on build variant; store review/policy and trust concerns.
- **Fix:** Keep `.env` on HTTPS or add a debug-only cleartext config; remove `SYSTEM_ALERT_WINDOW` from the main manifest (Expo adds it to debug only for dev tooling); drop external-storage permissions if unused.

### MOB-03 — Push notification registration is skipped with default config · **Medium-High**
- **Location:** `mobile/app.json:16` (`"extra": { "eas": { "projectId": "" } }`), `mobile/app.config.js:7` (`EXPO_PUBLIC_EAS_PROJECT_ID || …`), `mobile/app/_layout.jsx:28-39` (`getExpoPushTokenAsync` / `PUT /push-tokens/me`).
- **Reason:** `_layout.jsx:34-35` returns early when `Constants.expoConfig?.extra?.eas?.projectId` is falsy. No `EXPO_PUBLIC_EAS_PROJECT_ID` is set in `mobile/.env`, so with the current config no device ever registers a push token. No `Notifications.setNotificationHandler` / Android notification channel setup exists anywhere (grep found only the `getExpoPushTokenAsync` call).
- **Impact:** Order-status push notifications silently never reach devices; foreground notifications would not display even if a token existed.
- **Fix:** Set a real EAS project ID in `app.json`; configure a notification handler and Android channel; log/telemetry on registration skip.

### MOB-04 — Release build type is signed with the debug keystore · **Medium**
- **Location:** `mobile/android/app/build.gradle:100-116` (`release { signingConfig signingConfigs.debug }`), `versionCode 1` at `:95`.
- **Reason:** The generated release build type still points at the debug signing config (file `debug.keystore`, not tracked in git). `mobile-apk.yml:59-60` runs `assembleRelease`.
- **Impact:** "Release" APKs are debug-signed, unsuitable for Play Store upload/upgrades and not a trustworthy distribution key.
- **Fix:** Configure a release keystore via env/CI secrets (EAS credentials) and a real `signingConfigs.release`; bump `versionCode` per release.

### MOB-05 — Partial/inconsistent localization; language not persisted; hardcoded speech locale · **Medium**
- **Location:** `mobile/src/LanguageContext.jsx:3` (in-memory `useState('mr')`, resets on every app start); `mobile/app/(tabs)/orders.jsx:9,15-16` (hardcoded Marathi status map/title/subtitle/empty state); `mobile/app/(tabs)/udhari.jsx:14-27` (hardcoded Marathi alerts/titles/labels); `mobile/app/(tabs)/cart.jsx:118-145,151-165` (Alerts, headings, buttons, `Speech.speak('तुमची ऑर्डर मिळाली आहे', {language:'mr-IN'})` at `:144`); `mobile/app/login.jsx:19,24-34` (Marathi labels/alerts regardless of `text()` intent); `mobile/app/(tabs)/categories.jsx:19` (hardcoded Marathi placeholder).
- **Impact:** Toggling to English leaves Orders, Udhari, most of Cart, Login error text and shopping-card alerts in Marathi; voice confirmation always speaks Marathi; language choice resets on relaunch.
- **Fix:** Route all user-facing strings through `useLanguage().text()`; persist language in SecureStore/AsyncStorage; derive speech language from `language` (`mr-IN` / `en-IN`).

### MOB-06 — Safe-area / edge-to-edge gaps on several screens · **Medium**
- **Location:** `mobile/android/gradle.properties:53` (`edgeToEdgeEnabled=true`), `mobile/app/_layout.jsx:46-47` (no SafeAreaProvider/StatusBar in root), fixed tab bar `mobile/app/(tabs)/_layout.jsx:17` (`height:68,paddingTop:7,paddingBottom:8`), and screens with no SafeAreaView/insets: `mobile/app/(tabs)/index.jsx:219`, `(tabs)/cart.jsx:149-150`, `(tabs)/orders.jsx:15`, `(tabs)/udhari.jsx:16`, `(tabs)/categories.jsx:17`, `login.jsx:22`. (`profile.jsx:17`, `product.jsx:51`, `GuestBasket.jsx:94` do use `SafeAreaView`.)
- **Reason:** With edge-to-edge enabled, screens that don't apply insets draw behind the status bar/cutout; a hard-coded 68px tab bar with fixed padding overrides bottom-inset handling for gesture navigation.
- **Impact (static, not device-verified):** Titles like "सर्व वस्तू", "माझ्या ऑर्डर्स", cart header and login card can sit under the status bar/notch; tab labels can collide with the system gesture bar on gesture-nav devices.
- **Fix:** Wrap root in `SafeAreaProvider`, use `useSafeAreaInsets` (or `SafeAreaView edges={['top']}`) on every screen, and let the tab bar compute its height from insets (`paddingBottom: insets.bottom`, `height: 56/60 + insets.bottom`).

### MOB-07 — Accessibility gaps: unlabeled inputs, non-semantic text links, small targets · **Medium**
- **Location:** `mobile/src/components/UI.jsx:14-16` (`Field` renders `<Text>` label then `<TextInput>` with no `accessibilityLabel`/`aria-labelledby`), used by `cart.jsx:160` (name/phone/address fields without placeholders → TalkBack announces only "edit box"); `mobile/app/login.jsx:34` (`<Text onPress=…>` mode switch has no `accessibilityRole="button"`/`link`); `mobile/src/components/ProductTile.jsx:171` (stepper buttons 34×44px), badge/MRP/brand text at 10px (`:146,148,150,152,155,164`); `cart.jsx:157-161` option rows lack `minHeight`; `cart.jsx:156` coupon input has label (good).
- **Impact:** Screen-reader users cannot tell which field is focused; the register/login switch isn't announced as actionable; narrow steppers are mis-tapped.
- **Fix:** Pass `accessibilityLabel={label}` into `TextInput` in `Field`; use `Pressable accessibilityRole="button"` for the mode switch; make stepper buttons ≥44px; raise 10px text to ≥11–12dp.

### MOB-08 — Looping animations ignore reduce-motion · **Medium**
- **Location:** `mobile/app/(tabs)/cart.jsx:20-44` (`FlashyPurchaseButton`: `Animated.loop` on shimmer translate and arrow nudge start unconditionally while enabled; `useNativeDriver: true`), `mobile/src/components/ProductTile.jsx:27-41` (press spring and quantity pulse always run).
- **Impact:** Continuous movement for users with "Remove animations"/reduce-motion enabled; constant repaint/battery cost on the checkout CTA even when idle.
- **Fix:** Check `AccessibilityInfo.isReduceMotionEnabled()` (+ `reduceMotionChanged` listener) and skip loops/springs; stop shimmer when the button is not visible.

### MOB-09 — N+1 and redundant network calls in basket flows · **Medium**
- **Location:** `mobile/src/components/GuestBasket.jsx:39-45` (sequential `await api.get('/products/'+row.product_id)` per basket row), `mobile/src/components/ProductTile.jsx:50` (fetches `/products/:id` on every quantity change), `mobile/src/basket.js:30-32` (signed-in add = `POST /carts/` + `POST /cart-items/` after that GET).
- **Reason:** Product detail endpoint is among the slowest (backend logs show `/products/:product_id` ~4.5s). Guest basket with 10 rows issues 10 serial product requests; a signed-in "add" triggers 3 requests and can leave an empty cart if the second call fails.
- **Impact:** Very slow guest-cart load on mobile networks; sluggish add/step feedback; failure partial-state.
- **Fix:** Batch products by IDs or have `/cart-items`/`/carts` return needed info in one response; make signed-in add a single idempotent endpoint; avoid refetching full product detail to change quantity (send `quantity`/absolute target).

### MOB-10 — Smaller mobile gaps · **Low**
- `orders.jsx:15-16` and `udhari.jsx:16` have no `RefreshControl`/pull-to-refresh (only `useFocusEffect`); `index.jsx` and `categories.jsx` do.
- `categories.jsx:15` and `(tabs)/index.jsx:80` request `limit:50` with no pagination/infinite scroll; catalog pagination beyond 50 is unreachable.
- `app/product.jsx:57` renders `<Image>` unconditionally with no `onError` fallback when `image_url` is missing/invalid (`resolveMediaUrl` returns `undefined`).
- `login.jsx:13-20` submit only checks non-empty fields; no email format/length check; errors via generic `Alert`.
- `app.json:5` deep-link scheme `hariomkirana` is declared; verify production deep links (not tested).

---

## 5. Backend & security findings

### SEC-01 — Disallowed CORS origin returns HTTP 500 instead of 403 · **Medium**
- **Location:** `backend/middleware/security.js:36-58` (`callback(new Error('Not allowed by CORS'))` without `status`), `backend/middleware/errorHandler.js:5-8,24`.
- **Evidence:** Live `curl -H "Origin: https://evil.example" http://localhost:3000/products/` → **HTTP 500**; errorHandler maps errors without `err.status` to 500 `INTERNAL_SERVER_ERROR` and logs `UNHANDLED_EXCEPTION`.
- **Impact:** Wrong status semantics, noisy error logs/alerting, misleading monitoring; clients cannot distinguish rejection from outage.
- **Fix:** Create error with `status = 403`, `code = 'CORS_ORIGIN_DENIED'`; handle CORS errors explicitly before generic handler.

### SEC-02 — Login leaks account existence (status + timing) · **Medium**
- **Location:** `backend/controllers/authController.js:78-99`.
- **Reason:** Unknown email returns `400 Invalid email or password` immediately at `:85-87` **before** bcrypt compare, while known emails run `bcrypt.compare` at `:95` (cost 10/12) → timing difference reveals valid emails. Deactivated accounts short-circuit at `:90-93` with `403 "This account has been deactivated"` before any password check → anyone can probe whether an email exists and is deactivated.
- **Impact:** User/email enumeration; targeted phishing or account-state disclosure. Login limiter mitigates brute force but not single-probe enumeration.
- **Fix:** Always run a dummy bcrypt compare for unknown accounts; return the same generic `401 Invalid email or password` for unknown/deactivated/wrong-password; only branch on status after successful credential verification (or return identical body).

### SEC-03 — Tokens in localStorage + CSP allows `'unsafe-inline'` scripts · **Medium**
- **Location:** `frontend/src/utils/storage.js:13,28` (`localStorage.setItem`), `frontend/src/context/AuthContext.jsx:7-8,19-24` (hydrates/writes user/token via storage), `frontend/src/lib/axios.js:57-58` (refresh token in `sessionStorage`); `backend/middleware/security.js:13-22` (`scriptSrc: ["'self'", "'unsafe-inline'"]`, `styleSrc` includes `'unsafe-inline'`, `imgSrc` includes `http://localhost:3000` and `http://127.0.0.1:3000`).
- **Reason:** Any script execution (XSS or inline-script injection gap) can read the long-lived access token and the refresh token; allowing `'unsafe-inline'` scripts removes CSP's main XSS mitigation. Dev origins in production `img-src` are unnecessary.
- **Positive:** Helmet headers present (HSTS, `X-Frame-Options: DENY`, nosniff, Referrer-Policy, COOP/CORP), global rate limit 1500/15 min, stricter login/OTP/register limiters, parameterized SQL, ownership/IDOR checks in cart/return/review/order controllers, payment webhook HMAC with `timingSafeEqual` + idempotency, guest pickup server-side price/stock validation, admin route guards, mobile tokens in SecureStore with backup exclusion rules, no tracked secrets/keystores.
- **Fix:** Remove `'unsafe-inline'` from `script-src` (hashed/nonce Vite build or meta CSP), drop localhost from prod `img-src`; move refresh token to httpOnly Secure SameSite cookie (or at least keep access token in memory only) and shorten JWT lifetime.

### SEC-04 — Inconsistent password policy & bcrypt cost; unbounded `limit` param · **Low**
- **Location:** `backend/routes/authRoutes.js:13-26` (register password `minLength: 6`, no `maxLength`; username `minLength: 3`, no `maxLength`; login schema has no length bounds), `:9` (change-password requires `minLength: 12`), `backend/controllers/authController.js:52` (`bcrypt.hash(password, 10)`) vs `:191` (`bcrypt.hash(newPassword, 12)`); `backend/controllers/productController.js:436,440` (`limit = 10`, then `Math.max(1, parseInt(limit, 10))` with no upper clamp).
- **Reason:** Customers can register 6-char passwords that the change-password rule would reject (dead-end for weak passwords), hashing strength differs between registration and password change, unbounded password input reaches bcrypt (72-byte truncation/DoS of oversized bodies if body size limit is large), and catalog `limit` has no maximum.
- **Impact:** Weak credentials accepted; inconsistent security posture; potential resource abuse via oversized password payloads or huge product page size requests.
- **Fix:** Single shared password schema (e.g. min 8–12, max 72/128) for register/login/change; bcrypt cost 12 everywhere; clamp `limit` to e.g. `Math.min(100, …)` and validate integers.

### SEC-05 — Registration reveals existing email/username · **Info**
- **Location:** `backend/controllers/authController.js:40,49`.
- **Reason:** Distinct messages "An account with this email already exists" and `The name "X" is already taken`. Standard UX trade-off, rate-limited by `registerLimiter`; noted for completeness.

---

## 6. Build, CI & dependency findings

### OPS-01 — CI frontend build has no `VITE_API_BASE_URL`; local build bakes `localhost` · **High**
- **Location:** `.github/workflows/ci.yml:81-82` (`npm run build`, no env), `frontend/src/lib/axios.js:39` (`baseURL: import.meta.env.VITE_API_BASE_URL`), `frontend/vite.config.js:7-23` (preview proxy only for `/api` and `/uploads`; app calls `/products/`, `/store/...`, `/carts/` directly), untracked `frontend/.env` (`VITE_API_BASE_URL=http://localhost:3000`), `frontend/.env.example`.
- **Evidence:** Existing `frontend/dist/assets` embeds `localhost:3000` in 4 bundles (`index-*.js` ×4, `ProductDetails-*.js` ×3, `ProductWizard-*.js` ×1, `Reviews-*.js` ×2). Without the env var, `baseURL` is `undefined`, so requests go to the static host origin and 404 (no rewrite for `/products`, etc.).
- **Impact:** CI-produced web artifact either points at localhost or fails all API calls in deployment unless the hosting pipeline injects `VITE_API_BASE_URL`. Releases are not reproducible from CI alone.
- **Fix:** Make `VITE_API_BASE_URL` a required build env/secret from the deploy workflow and fail build when missing; preferably use same-origin `/api` base + proxy rewrite so one artifact works everywhere.

### OPS-02 — Expo SDK version drift (expo-doctor 19/20) · **High**
- **Location:** `mobile/package.json` dependencies vs SDK 58 expectations.
- **Evidence:** `npx expo-doctor` fails the version-alignment check, listing: `expo ~58.1.1` (expected ~58.1.4), `expo-router ~58.0.33` (expected ~58.1.1), `expo-notifications ~58.1.11`, `expo-secure-store ~58.0.3`, `expo-status-bar ~58.0.5`, `react-native 0.88.1` (expected 0.88.2), `react-native-screens ~4.30.1` (expected ~4.31.0).
- **Impact:** Mismatched native module versions can cause runtime crashes, unexpected behaviour with New Architecture (`newArchEnabled=true`) and make EAS builds/updates unpredictable; `expo export` currently succeeds.
- **Fix:** `npx expo install --fix` (or `npx expo install expo@~58.1.4 …`) then re-run `expo-doctor` and `expo export`; pin exact patch versions.

### OPS-03 — Dependency advisories & CI coverage gaps · **Medium**
- **Evidence:**
  - Backend: `npm audit --omit=dev` → **1 moderate**: `semver` ReDoS (GHSA-rfgr-cjwv-66j6), fixable via `npm audit fix`.
  - Mobile: **7 moderate** (`lucide-react-native` → `react-native-svg`, `minimatch`, `semver`).
  - Frontend: 0.
  - CI: `.github/workflows/ci.yml:36` runs `npm audit --audit-level=critical`, so moderates never fail CI; frontend job (`ci.yml:78-82`) runs lint + build only — does **not** run `npm run test:media`; `mobile-apk.yml` builds the APK without running tests, lint or `expo-doctor`; `mobile/package.json` has no lint/typecheck/component-test script (only `test:media`).
- **Impact:** Known moderate advisories ship silently; regressions in web/mobile logic are not gated; mobile screen code has no automated test coverage.
- **Fix:** Apply `npm audit fix` in backend (and evaluate mobile upgrades); lower audit gate to `high`; run `test:media` in CI; add `expo-doctor` + tests to mobile workflow.

### OPS-04 — `.gitignore` gaps for local secrets/keystores · **Low**
- **Evidence:** Untracked local files exist on disk (`backend/.env`, `frontend/.env`, `mobile/.env`, `mobile/android/app/debug.keystore`) — contents not printed and none are tracked in git. `.gitignore` covers `.env`, `.env.local`, `.env.production` (`frontend`), but not `.env.development`, `.env.staging`, `*.keystore`, `*.jks`.
- **Impact:** A future contributor can accidentally commit staging/dev env variants or a release keystore.
- **Fix:** Add `.env.*` with `!.env.example` exceptions globally, plus `*.keystore`, `*.jks`, `*.p12`; keep `debug.keystore` ignored.

---

## 7. Latency & performance

### 7.1 Web route load times (Playwright sweep, dev server; seconds until settle)

| Route | w320 | w390 | w768 | w1440 | Note |
| --- | --- | --- | --- | --- | --- |
| cart-customer | **24.1** | **14.5** (9.7 first run) | 4.0 | 5.7 | duplicate calls + slow summary (WEB-04) |
| admin-customer-detail | **19.1** | **14.4** | 5.2 | 7.9 | heavy queries |
| cart-guest | **19.2** | 6.1 | 12.0 | 5.7 | |
| product-detail | 11.1 | 7.9 | 12.3 | **14.9** | `/products/:id` logged at 4.46s server-side |
| admin-product-create | **14.9** | 6.3 | 5.7 | 6.5 | |
| admin-orders | 6.4 | **13.9** | 3.6 | 6.4 | |
| admin-analytics | **13.8** | 11.2 | 12.6 | 10.3 | `/admin/analytics/sales` ~1.4–1.5s server |
| checkout-customer | **13.3** | 10.4 | 8.2 | 8.2 | |
| notifications-customer | 5.1 | **10.5** | 3.9 | 6.9 | |
| admin-product-edit | 11.3 | 7.7 | 6.4 | **12.7** | |
| admin-products | 6.0 | 5.7 | **10.1** | 5.6 | earlier run peaked at 15.8s (w1440) |
| home | 6.5 | 6.9 | 4.3 | 4.8 | |
| admin-delivery | 10.9 | 9.4 | 6.4 | 9.9 | |
| admin-coupons | 6.1 | 6.6 | 5.1 | **10.4** | |
| admin-settings | 6.7 | 5.9 | 3.9 | 8.5 | |
| notfound | **14.2** | 4.6 | 2.6 | 4.7 | dev-mode first-hit compile likely |

Full 36-route × 5-viewport data: `sweep.json` + `sweep-w1440_w390.json` in the QA workspace (not committed).

### 7.2 Server-side GET timings (Node fetch probe against `localhost:3000`, 3 runs each)

| Endpoint | Status | Median-ish time |
| --- | --- | --- |
| `GET /api/health` | 200 | 4–11 ms |
| `GET /store/categories` | 200 | 0.15–0.18 s |
| `GET /products/?limit=100` (30 items) | 200 | 0.45–0.59 s |
| `GET /products/` (default 10 items) | 200 | 0.31–1.30 s |
| `GET /me/profile` | 200 | 0.33–0.38 s |
| `GET /orders/my-orders` | 200 | 0.32–0.41 s |
| `GET /admin/products` | 200 | 0.48–0.64 s |
| `GET /admin/orders` | 200 | ~0.31 s |
| `GET /admin/customers` | 200 | ~0.31–0.33 s |
| `GET /delivery/options` | 200 | 0.47–1.42 s |
| `GET /cart-items/78` | 200 | 0.49–0.59 s |
| `GET /admin/analytics/sales` | 200 | **1.41–1.48 s** |

**Backend log signals:** `DB_SLOW_QUERY` 1.3–4.5 s and `API_SLOW_ENDPOINT` for `GET /products/:product_id` **4.455 s**, `/admin/analytics/sales` ~1.5 s, cart/reviews/profile endpoints 0.5–3.5 s. Root cause is dominated by remote database/round-trip latency plus sequential per-route fetches, not local CPU.

**Hotspots / causes:**
- Sequential guard bootstrap (`/store/profile`) before page data, then several serialized data calls per page.
- Cart waterfall (5 sequential-ish stages, 3 duplicate calls each for items/products/summary).
- Product detail single request up to 4.5 s server-side.
- Admin pages fetch analytics/detail aggregates with slow queries; `admin-customer-detail` does multiple dependent reads.
- Dev servers (unminified Vite, cold module transforms) inflate absolute numbers vs a production static build; but server slow-query logs confirm real backend latency.

**Fixes:** Cache static-ish data (`/store/categories`, `/delivery/options`, `/store/profile` settings) at the backend/CDN; batch per-page data into composite endpoints (cart bootstrap; admin customer detail); add DB indexes and review slow queries (`DB_SLOW_QUERY` logs); dedupe frontend effects; precompute analytics or cache results.

---

## 8. What was verified as working (non-issues)

- **Login password toggle** works: reveals password, `aria-pressed="true"`, label switches to "पासवर्ड लपवा" (44×44).
- **Login validation a11y basics**: `role="alert"` field errors, `aria-invalid`, `aria-describedby` wired.
- **Admin drawer**: overlay, Escape close, focus first nav item, focus trap, focus restore, background `body` clip; closed sidebar hidden via `visibility: hidden`.
- **Home mobile drawer**: opens 300px, body scroll locked, focus on 44px close button, 44px links.
- **Cart CTA buttons not clipped**: probe4 at w320 measured `.cart-summary-card__checkout-btn` 267×48, clientWidth = scrollWidth = 265, both child spans inside bounds; sticky button text range inside bounds (120px client vs 123 scroll from padding/border only). Earlier probe3 scrollWidth 605/258 was a **false positive** caused by the animated `::before` shimmer pseudo-element (`CartSummary/index.css:249-266`) with `overflow: hidden` — no visual clipping.
- **No broken images** in the sweep at load time (cart placeholder issue is about missing upstream URLs, not failed loads).
- **Encoding** clean (no U+FFFD); Devanagari renders correctly from UTF-8 source (PowerShell console artifacts excluded).
- **No unsafe HTML injection sinks** in frontend (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write` absent); `target=_blank` links carry `rel="noreferrer"`.
- **Route guards/ownership**: guest-only and auth redirects behave (`profile-guest` → `/login`), expected 404 for missing product only, ownership/IDOR checks, webhook signature verification and guest pickup validation present.
- **Tests/builds**: backend 110 pass, media tests 2/2 + 2/2, lint clean, both exports successful.

---

## 9. Prioritized remediation plan

**P0 — this sprint**
1. **WEB-01**: `minmax(0,1fr)` + `min-width:0` on checkout grid/wrap/fieldsets; verify at 320/360.
2. **WEB-03 / MOB-01**: return `image_url` (and names) from `/cart-items/:cart_id`, or fix web fetch to cover all items; brand-consistent fallback.
3. **WEB-02**: responsive product cards/stacked rows at ≤767px; wrapping names; ≥12px SKU.
4. **OPS-01**: inject + require `VITE_API_BASE_URL` in CI/deploy (or same-origin `/api`).
5. **OPS-02 / MOB-02 / MOB-04**: `expo install --fix`, HTTPS API/proper release manifest, real release signing config.
6. **SEC-01 / SEC-02**: CORS 403 error type; uniform login response + dummy bcrypt.

**P1 — next**
7. **WEB-04 / MOB-09 / performance**: loading placeholders for totals, dedupe cart fetches, batch endpoints, DB/index review for `/products/:id`, analytics, admin customer detail.
8. **MOB-03**: configure EAS project ID, notification handler/channel.
9. **WEB-05 / WEB-06 / WEB-07 / WEB-08 / WEB-09**: checkout header stack, legend restructure, darker muted token, 12px floor, 44px targets.
10. **SEC-03**: remove `unsafe-inline` from CSP; token storage hardening.
11. **MOB-05 / MOB-06 / MOB-07 / MOB-08**: full i18n + persistence, SafeAreaProvider/insets, accessible Field/labels, reduce-motion support.

**P2 — backlog**
12. **WEB-10 / WEB-11 / WEB-12**, **MOB-10**, **SEC-04**, **OPS-03 / OPS-04**: dialog roles, validation focus, 44px nav, refresh controls/pagination, password/limit schema unification, `npm audit fix`, CI tests + audit level, `.gitignore` hardening.

---

## 10. Limitations & notes

- **Read-only guarantee:** All non-GET requests to `:3000` were aborted in Playwright probes; only GET requests hit the live backend. Checkout submission, payment, profile save, login submits and admin mutations were **not** executed against real data.
- **Expo runtime not executed:** No emulator/device available and `react-native-web` is not installed, so mobile runtime layout/overlap/timing claims are static analysis of JSX/styles plus `expo export` + `expo-doctor`; they were not visually verified on Android.
- **Contrast measurement:** Automated computed-style contrast ran at w390 on login, home, cart, checkout, admin dashboard and admin products; gradient-background buttons produced false positives and were excluded manually. Other pages/components were reviewed via shared tokens.
- **Keyboard/focus-visible audit** and real screen-reader testing were not performed.
- **Sweep timing methodology:** `loadMs` is the probe's settle time on Vite dev + local backend + remote Supabase; absolute values overstate production static hosting, but relative hotspots and backend slow-query logs (1.3–4.5 s) reflect real backend latency.
- **Run-to-run variance:** Supabase network latency varied between runs (e.g. cart 9.7 s vs 14.5 s at w390); numbers are sampled measurements, not benchmarks.
- **Artifacts:** Probe scripts/results (`probe3.json`, `probe4.json`, `sweep*.json`, screenshots) are in the QA temp workspace; no repository source files were modified for this audit beyond adding this report. Local dev servers used during testing were left running for inspection.
