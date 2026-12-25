# Google sign-in for HariOm Kirana

The website and Android app share one Google OAuth web client. Android opens the system browser and returns to the installed app using the existing `hariomkirana` scheme. The backend exchanges the code with Google and issues the same access and refresh tokens used for email and phone login.

## Configuration

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` on the backend only. Keep the downloaded credentials outside the repository. Missing credentials hide the Google buttons. The Google client redirect URI must match the backend value exactly.

| Environment | FRONTEND_URL | GOOGLE_REDIRECT_URI |
| --- | --- | --- |
| Local | http://localhost:5173 | http://localhost:3000/login/social/google |
| Vercel | https://hariom-kirana.vercel.app | https://hariom-kirana-api.vercel.app/login/social/google |

Start the local web flow at the configured frontend origin. The browser stores the PKCE verifier in session storage for this tab. Android uses SecureStore. Google returns to the API, which redirects to login or profile with a ticket valid for two minutes. Only the initiating client can exchange the ticket. The redirect never includes app tokens.

## Existing accounts

A known Google subject signs into the same active customer account. For an unlinked account, automatic linking requires exactly one matching active customer, the same independently verified email in HariOm, and a Google-verified Gmail or Workspace identity. Existing password registrations have no proof of email ownership. Leave their verified_email field empty. Never copy the registration address into that field as a bulk update.

For all other eligible matches, the sign-in screen asks for the existing password or an already verified phone number when SMS is configured. The client holds an opaque request in memory for up to five minutes. The server checks the authenticated customer, email, session version and unused Google identity before consuming the request and linking. Restart Google sign-in after expiry. The password and phone login methods remain available. Profile linking still works on older clients.

## Database and test plan

After [013_google_login](../backend/migrations/runtime/013_google_login.js), the backend requires [014_google_linking](../backend/migrations/runtime/014_google_linking.js). It adds a verified email value and restricted, short-lived link requests. The migration must be applied and recorded by the migration runner before starting this backend version. Follow the [schema migration gate](DEPLOYMENT.md#schema-migration-gate) for a dedicated non-production target. The CLI rejects production targets. Startup never applies migrations.

Run `node --test tests/googleLogin.test.js` from the backend directory for isolated checks. This test applies the migration in memory, signs test tokens locally and simulates Google's token and key endpoints. It needs no real credentials.

For a later interactive test, use Google test accounts and a separate test database.

1. Register a new customer through Google. Sign out and sign in again. Check that the customer ID and cart remain the same.
2. Use Google with an existing email account. Confirm the existing password or linked phone on the login screen, then sign out and choose Google again. Confirm the original orders are visible after Google sign-in.
3. Check cancellation, a mismatched Google email, and protected checkout navigation.
4. Test a native Android build with the registered scheme. Point `EXPO_PUBLIC_API_URL` to the test backend. For a USB-connected test device using the local callback, forward the device's localhost port with `adb reverse tcp:3000 tcp:3000` and use a development build that allows local HTTP. Otherwise use an HTTPS test backend with its own registered callback. Confirm both the login and profile redirects return to the installed app.
5. Keep the Google project in Testing until the live checks and production branding review are complete.

