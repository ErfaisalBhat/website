const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const Result = require('../models/Result');
const { isConfigured } = require('../utils/zohoPayments');
const { handlePaidLinkEvent, isPhysicalCertificatePayment } = require('../utils/physicalCertificatePayments');
const { handleOnlinePaidLink, isOnlineCertificatePayment } = require('../utils/onlineCertificatePayments');

// Zoho signs every message with the key from Settings > Developer Space > Webhooks, and
// sends the signature as "t=<time>,v=<signature>", made from "<time>.<message>".
// https://www.zoho.com/in/payments/developerdocs/webhooks/verification/
const isSignedByZoho = (req) => {
  const secret = process.env.ZOHO_WEBHOOK_SECRET;
  const header = req.get('x-zoho-webhook-signature') || '';
  const time = header.match(/(?:^|,)\s*t=([^,]+)/)?.[1];
  const signature = header.match(/(?:^|,)\s*v=([^,]+)/)?.[1]?.trim();
  if (!secret || !time || !signature || !req.rawBody) return false;

  // Zoho's guide doesn't say if the key is used as text or as the bytes it spells out, or
  // if the signature is hex or base64. Each needs the secret key, so all are accepted.
  const keys = [secret];
  if (/^([0-9a-f]{2})+$/i.test(secret)) keys.push(Buffer.from(secret, 'hex'));
  const received = Buffer.from(signature, /^[0-9a-f]{64}$/i.test(signature) ? 'hex' : 'base64');

  return keys.some((key) => {
    const expected = crypto.createHmac('sha256', key).update(`${time}.`).update(req.rawBody).digest();
    return received.length === expected.length && crypto.timingSafeEqual(received, expected);
  });
};

// POST /api/zoho/webhook
router.post('/webhook', async (req, res) => {
  try {
    // Anyone can send a message to this address, so an unsigned one is never acted on
    if (!isSignedByZoho(req)) {
      console.warn(process.env.ZOHO_WEBHOOK_SECRET
        ? '⚠️ Zoho webhook refused: its signature does not match ZOHO_WEBHOOK_SECRET. If this was a real payment, copy the signing key from Zoho into .env again.'
        : '⚠️ Zoho webhook refused: ZOHO_WEBHOOK_SECRET is not set in .env');
      return res.status(401).send('Invalid signature');
    }

    const payload = req.body;
    const payment = payload?.event_object?.payment;
    console.log('📩 Zoho webhook:', payload.event_type);

    // Payment links are matched to the exact online or physical certificate they were made for
    if (payload.event_type === 'payment_link.paid') {
      const linkId = payload.event_object?.payment_links?.payment_link_id;
      if (!(await handleOnlinePaidLink(linkId))) await handlePaidLinkEvent(linkId, req.app.get('io'));
      return res.status(200).send('Webhook processed successfully');
    }

    // Zoho sends 'payment.succeeded' with status: 'succeeded'. Only the old fixed checkout
    // page needs it, and that page is only used while payment links are not set up.
    if (payload.event_type === 'payment.succeeded' && payment?.status === 'succeeded' && !isConfigured()) {
      if (await isPhysicalCertificatePayment(payment) || await isOnlineCertificatePayment(payment)) {
        return res.status(200).send('Webhook processed successfully');
      }

      // Zoho may send the same payment twice, and it must only unlock one certificate
      const paymentId = String(payment.payment_id || '');
      if (!paymentId || await Result.exists({ transactionId: paymentId })) {
        return res.status(200).send('Webhook processed successfully');
      }

      // Find the result that was most recently marked as payment initiated
      // within the last 30 minutes (to avoid matching stale records)
      const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

      const result = await Result.findOne({
        paymentInitiated: true,
        paymentStatus: 'unpaid',
        paymentInitiatedAt: { $gte: thirtyMinutesAgo }
      }).sort({ paymentInitiatedAt: -1 });

      if (result) {
        result.paymentStatus = 'paid';
        result.lastPaidAt = new Date();
        result.transactionId = paymentId;
        result.paymentInitiated = false;
        await result.save();
        console.log(`✅ Certificate unlocked for Result ID: ${result._id} | Roll No: ${result.rollNo}`);
      } else {
        console.warn('⚠️ Payment succeeded but no matching pending payment found! Payment ID:', paymentId);
      }
    }

    // Always return 200 OK to Zoho
    res.status(200).send('Webhook processed successfully');
  } catch (error) {
    console.error('❌ Webhook Error:', error);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
