# Razorpay online payments

Cash on Delivery remains the default checkout method. Online checkout uses Razorpay Standard Checkout and remains hidden until the server has all required configuration.

## Configure the backend

Set these variables in the backend environment or deployment secret store:

```dotenv
RAZORPAY_ENABLED=true
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

Use Razorpay test mode first. Keep the key secret and webhook secret on the server; only the key ID is sent to the browser. Never put either secret in a `VITE_` variable. For Docker Compose, provide the same values in the environment used to launch Compose.

## Configure the Razorpay dashboard

1. Create API keys in test mode and enable automatic payment capture for the account.
2. Add a webhook pointing to `https://<your-domain>/api/payments/webhook/razorpay`. This path works through the supplied Docker Nginx configuration and when calling the backend directly.
3. Use the exact webhook secret in `RAZORPAY_WEBHOOK_SECRET` and subscribe to `payment.captured` and `payment.failed`.
4. Place a test order and verify that checkout success and webhook confirmation both show the order as paid.
5. Before going live, create live-mode keys, replace all three secrets, use the production webhook URL, and run a small live transaction.

The server creates Razorpay orders from the stored order total, verifies checkout signatures and the provider's captured payment details, and validates webhook signatures against the unmodified request body. Provider credentials are required before the online option appears; otherwise checkout continues to offer COD.

The order database records the Razorpay order and payment IDs and deduplicates webhook event IDs. A captured payment is finalized once and supplier payouts use their existing idempotency keys.
