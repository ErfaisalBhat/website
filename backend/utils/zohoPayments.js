// Zoho Payments API client (payment links).
// Docs: https://www.zoho.com/in/payments/api/v1/payment-links/
// The OAuth refresh token needs scopes ZohoPay.payments.CREATE and ZohoPay.payments.READ

const TIMEOUT_MS = 10000;

const apiBase = () => process.env.ZOHO_PAYMENTS_API_BASE || 'https://payments.zoho.in/api/v1';
const accountsBase = () => process.env.ZOHO_ACCOUNTS_BASE || 'https://accounts.zoho.in';

const isConfigured = () => Boolean(
  process.env.ZOHO_PAYMENTS_ACCOUNT_ID &&
  process.env.ZOHO_CLIENT_ID &&
  process.env.ZOHO_CLIENT_SECRET &&
  process.env.ZOHO_REFRESH_TOKEN
);

let cachedToken = null; // { value, expiresAt }

const getAccessToken = async () => {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;

  const response = await fetch(`${accountsBase()}/oauth/v2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: process.env.ZOHO_CLIENT_ID,
      client_secret: process.env.ZOHO_CLIENT_SECRET,
      refresh_token: process.env.ZOHO_REFRESH_TOKEN
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const data = await response.json().catch(() => ({}));

  // Zoho can report token errors with HTTP 200, so check for the token itself
  if (!data.access_token) {
    throw new Error(`Zoho token request failed: ${data.error || `HTTP ${response.status}`}`);
  }

  // Zoho may send expires_in in milliseconds, with the seconds in expires_in_sec.
  // Tokens last an hour, so cap it there, and renew a minute early.
  const seconds = Math.min(Number(data.expires_in_sec || data.expires_in) || 3600, 3600);
  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + (seconds - 60) * 1000
  };
  return cachedToken.value;
};

const request = async (method, path, body, isRetry = false) => {
  const token = await getAccessToken();
  const accountId = encodeURIComponent(process.env.ZOHO_PAYMENTS_ACCOUNT_ID);
  const response = await fetch(`${apiBase()}${path}?account_id=${accountId}`, {
    method,
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      ...(body && { 'Content-Type': 'application/json' })
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });

  // The token was rejected (expired or revoked early): get a new one and try once more
  if (response.status === 401) {
    cachedToken = null;
    if (!isRetry) return request(method, path, body, true);
  }

  const data = await response.json().catch(() => ({}));
  const link = Array.isArray(data.payment_links) ? data.payment_links[0] : data.payment_links;
  if (!response.ok || !link) {
    throw new Error(`Zoho ${method} ${path} failed: ${data.message || `HTTP ${response.status}`}`);
  }
  return link;
};

const createPaymentLink = ({ amount, description, referenceId, email, phone, returnUrl }) =>
  request('POST', '/paymentlinks', {
    amount,
    currency: 'INR',
    description,
    reference_id: referenceId,
    email,
    phone,
    return_url: returnUrl
  });

const getPaymentLink = (paymentLinkId) =>
  request('GET', `/paymentlinks/${encodeURIComponent(paymentLinkId)}`);

const studentPortalUrl = (path) => (
  `${(process.env.STUDENT_PORTAL_URL || 'https://results.vminstitute.in').replace(/\/+$/, '')}${path}`
);

// Webhook: payment.succeeded. This event may also fire for payment links, and the
// fixed checkout page's handler unlocks whichever student started paying last. Returns
// true when the payment was made on one of this model's links, so it can be skipped.
const isPaymentForModel = async (payment, Model, referencePattern) => {
  const text = JSON.stringify([
    payment.reference_number, payment.invoice_number, payment.description, payment.meta_data
  ]);
  if (referencePattern.test(text)) return true;

  const paymentId = String(payment.payment_id || '');
  if (!paymentId) return false;
  if (await Model.exists({ paymentId })) return true;

  // The event didn't name a reference: look for this payment on the open links
  const open = await Model.find({
    status: 'awaiting_payment',
    paymentLinkId: { $ne: null },
    amount: Number(payment.amount) || 0
  }).sort({ updatedAt: -1 }).limit(20);

  const links = await Promise.allSettled(open.map((a) => getPaymentLink(a.paymentLinkId)));
  links.filter((l) => l.status === 'rejected')
    .forEach((l) => console.error('Payment link check failed:', l.reason.message));
  return links.some((l) => (
    l.status === 'fulfilled' && (l.value.payments || []).some((p) => String(p.payment_id) === paymentId)
  ));
};

module.exports = { isConfigured, createPaymentLink, getPaymentLink, studentPortalUrl, isPaymentForModel };
