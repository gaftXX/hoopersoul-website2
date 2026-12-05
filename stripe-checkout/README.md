# Hoopers Soul — Stripe Checkout Worker

Creates a Stripe Checkout Session for the single shop product when the customer confirms size + purchase.

## Deployed URL

`https://hoopersoul-stripe-checkout.ordcode-lib.workers.dev`

## One-time setup

1. Get a secret key from [Stripe Dashboard → API keys](https://dashboard.stripe.com/apikeys) (`sk_test_…` or `sk_live_…`).
2. From this folder:

```bash
npx wrangler secret put STRIPE_SECRET_KEY
```

3. In the Shopify theme editor (Shop page), set **Stripe Checkout endpoint** to the Worker URL above (already set in `templates/page.shop.json`).

## Flow

Buy now → confirmation popup → Confirm → Worker creates Checkout Session → customer pays on Stripe’s hosted page.
