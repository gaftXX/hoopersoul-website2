/**
 * Creates a Stripe Checkout Session for the shop pre-order.
 * Secrets: STRIPE_SECRET_KEY
 * Vars: PRODUCT_NAME, PRODUCT_AMOUNT_CENTS, PRODUCT_CURRENCY, STRIPE_PRICE_ID, ALLOWED_ORIGINS
 */

const DEFAULT_AMOUNT = 174800; // €1,748.00 fallback only
const DEFAULT_CURRENCY = 'eur';
const DEFAULT_NAME = 'Unknown Tshirt';

function corsHeaders(origin, allowed) {
  const ok =
    !allowed.length ||
    allowed.includes('*') ||
    (origin && allowed.includes(origin));
  return {
    'Access-Control-Allow-Origin': ok && origin ? origin : allowed[0] || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

async function stripeGet(path, env) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
    },
  });
  return res.json().catch(() => null);
}

async function resolvePriceId(env, productName) {
  if (env.STRIPE_PRICE_ID) return String(env.STRIPE_PRICE_ID).trim();

  const query = encodeURIComponent(`active:'true' AND name~"${productName}"`);
  const search = await stripeGet(`/products/search?query=${query}&limit=5`, env);
  const products = Array.isArray(search?.data) ? search.data : [];
  const exact =
    products.find((p) => String(p.name || '').toLowerCase() === productName.toLowerCase()) ||
    products[0];

  if (exact?.default_price) {
    return typeof exact.default_price === 'string'
      ? exact.default_price
      : exact.default_price.id;
  }

  if (exact?.id) {
    const prices = await stripeGet(
      `/prices?product=${encodeURIComponent(exact.id)}&active=true&limit=5`,
      env
    );
    const price = Array.isArray(prices?.data) ? prices.data[0] : null;
    if (price?.id) return price.id;
  }

  return null;
}

export default {
  async fetch(request, env) {
    const allowed = String(env.ALLOWED_ORIGINS || '*')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin, allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return json({ error: 'Method not allowed' }, 405, headers);
    }

    if (!env.STRIPE_SECRET_KEY) {
      return json(
        { error: 'Stripe is not configured (missing STRIPE_SECRET_KEY).' },
        500,
        headers
      );
    }

    let payload = {};
    try {
      payload = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400, headers);
    }

    const size = String(payload.size || '').trim();
    if (!size) {
      return json({ error: 'Size is required' }, 400, headers);
    }

    const catalogName = String(env.PRODUCT_NAME || DEFAULT_NAME).trim();
    const title = String(payload.title || catalogName).trim();
    const amount = Number(env.PRODUCT_AMOUNT_CENTS || DEFAULT_AMOUNT);
    const currency = String(env.PRODUCT_CURRENCY || DEFAULT_CURRENCY).toLowerCase();
    const successUrl =
      String(payload.successUrl || '').trim() ||
      'https://hoopers-soul.myshopify.com/pages/shop?paid=1';
    const cancelUrl =
      String(payload.cancelUrl || '').trim() ||
      'https://hoopers-soul.myshopify.com/pages/shop';

    const params = new URLSearchParams();
    params.set('mode', 'payment');
    params.set('allowed_payment_method_types[0]', 'card');
    params.set('success_url', successUrl);
    params.set('cancel_url', cancelUrl);
    params.set('client_reference_id', size);
    params.set('metadata[size]', size);
    params.set('metadata[product]', catalogName);
    if (payload.variantId) params.set('metadata[variantId]', String(payload.variantId));
    params.set('line_items[0][quantity]', '1');

    const priceId = await resolvePriceId(env, catalogName);
    if (priceId) {
      params.set('line_items[0][price]', priceId);
    } else {
      // Fallback only if the catalog product/price can't be found
      params.set('line_items[0][price_data][currency]', currency);
      params.set('line_items[0][price_data][unit_amount]', String(Math.round(amount)));
      params.set(
        'line_items[0][price_data][product_data][name]',
        `${catalogName} — ${size}`
      );
      params.set(
        'line_items[0][price_data][product_data][description]',
        `Size ${size} · Pre-order`
      );
    }

    // Keep size visible on the Checkout page even when using a catalog price
    params.set(
      'custom_text[submit][message]',
      `Pre-order · Size ${size} · ${title}`
    );

    const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });

    const stripeJson = await stripeRes.json().catch(() => null);
    if (!stripeRes.ok || !stripeJson?.url) {
      const message =
        stripeJson?.error?.message ||
        'Stripe Checkout Session could not be created.';
      return json({ error: message }, 502, headers);
    }

    return json({ url: stripeJson.url, id: stripeJson.id }, 200, headers);
  },
};
