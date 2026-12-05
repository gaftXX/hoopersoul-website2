/**
 * Creates a Stripe Checkout Session for the shop pre-order.
 * Secrets: STRIPE_SECRET_KEY
 * Vars: PRODUCT_NAME, PRODUCT_AMOUNT_CENTS, PRODUCT_CURRENCY, STRIPE_PRICE_ID, ALLOWED_ORIGINS
 */

const DEFAULT_AMOUNT = 5999; // €59.99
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

async function resolveProductId(env, productName) {
  if (env.STRIPE_PRODUCT_ID) return String(env.STRIPE_PRODUCT_ID).trim();

  const query = encodeURIComponent(`active:'true' AND name~"${productName}"`);
  const search = await stripeGet(`/products/search?query=${query}&limit=5`, env);
  const products = Array.isArray(search?.data) ? search.data : [];
  const exact =
    products.find((p) => String(p.name || '').toLowerCase() === productName.toLowerCase()) ||
    products[0];

  return exact?.id || null;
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

    // Match landing/shop countdown: 6 Dec 2026, 6:00 PM GMT+1
    const DROP_AT_MS = Date.parse(env.DROP_AT || '2026-12-06T17:00:00.000Z');
    if (Number.isFinite(DROP_AT_MS) && Date.now() < DROP_AT_MS) {
      return json(
        { error: 'Pre-order opens 6 DEC 6PM GMT+1.' },
        403,
        headers
      );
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
    params.set('billing_address_collection', 'required');
    // All Stripe-supported shipping countries (excludes Stripe-blocked codes)
    const shipCountries = [
      'AC', 'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AT', 'AU', 'AW', 'AX', 'AZ',
      'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS',
      'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO',
      'CR', 'CV', 'CW', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER',
      'ES', 'ET', 'FI', 'FJ', 'FK', 'FO', 'FR', 'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL',
      'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HN', 'HR', 'HT', 'HU', 'ID',
      'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI',
      'KM', 'KN', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV',
      'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MK', 'ML', 'MM', 'MN', 'MO', 'MQ', 'MR', 'MS', 'MT',
      'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU',
      'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PY', 'QA',
      'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL',
      'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SZ', 'TA', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ',
      'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'US', 'UY', 'UZ', 'VA',
      'VC', 'VE', 'VG', 'VN', 'VU', 'WF', 'WS', 'XK', 'YE', 'YT', 'ZA', 'ZM', 'ZW', 'ZZ'
    ];
    shipCountries.forEach((code, i) => {
      params.set(`shipping_address_collection[allowed_countries][${i}]`, code);
    });
    params.set('phone_number_collection[enabled]', 'true');
    params.set('success_url', successUrl);
    params.set('cancel_url', cancelUrl);
    params.set('client_reference_id', size);
    params.set('metadata[size]', size);
    params.set('metadata[product]', catalogName);
    if (payload.variantId) params.set('metadata[variantId]', String(payload.variantId));
    params.set('line_items[0][quantity]', '1');

    // Always charge PRODUCT_AMOUNT_CENTS (€59.99) — do not reuse old Stripe catalog prices
    params.set('line_items[0][price_data][currency]', currency);
    params.set('line_items[0][price_data][unit_amount]', String(Math.round(amount)));
    const productId = await resolveProductId(env, catalogName);
    if (productId) {
      params.set('line_items[0][price_data][product]', productId);
    } else {
      params.set(
        'line_items[0][price_data][product_data][name]',
        `${title} — ${size}`
      );
      params.set(
        'line_items[0][price_data][product_data][description]',
        `Size ${size} · Pre-order`
      );
    }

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
