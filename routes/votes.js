const express = require('express');
const router = express.Router();
const axios = require('axios');
const supabase = require('../lib/supabase');

const PAYSTACK_BASE = 'https://api.paystack.co';
const VOTE_PRICE_KSH = 20;

function paystackHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json',
  };
}

// Normalize any Kenyan phone input (07XXXXXXXX, 7XXXXXXXX, 2547XXXXXXXX, +2547XXXXXXXX)
// into the +2547XXXXXXXX / +2541XXXXXXXX format Paystack's M-PESA charge expects.
function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, '');
  let national;
  if (digits.startsWith('254') && digits.length === 12) national = digits;
  else if (digits.startsWith('0') && digits.length === 10) national = `254${digits.slice(1)}`;
  else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) national = `254${digits}`;
  else national = digits; // fall back as-is; validation below will catch it
  return `+${national}`;
}

// POST /api/vote — initiate STK push for a nominee
// body: { nominee_id, phone, votes }
router.post('/', async (req, res) => {
  const { nominee_id, phone, votes } = req.body;

  if (!nominee_id || !phone || !votes || votes < 1) {
    return res.status(400).json({ error: 'nominee_id, phone and votes (>=1) are required' });
  }

  const normalizedPhone = normalizePhone(phone);
  if (!/^\+254(7|1)\d{8}$/.test(normalizedPhone)) {
    return res.status(400).json({ error: 'Invalid phone number format' });
  }

  // check voting is open
  const { data: setting } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'voting_open')
    .single();
  if (setting && setting.value !== 'true') {
    return res.status(403).json({ error: 'Voting is currently closed' });
  }

  const { data: nominee, error: nomErr } = await supabase
    .from('nominees')
    .select('id, category_id, full_name')
    .eq('id', nominee_id)
    .single();

  if (nomErr || !nominee) return res.status(404).json({ error: 'Nominee not found' });

  const amount = votes * VOTE_PRICE_KSH;
  const reference = `KPEA-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  // record a pending vote row first
  const { error: insertErr } = await supabase.from('votes').insert({
    nominee_id: nominee.id,
    category_id: nominee.category_id,
    phone: normalizedPhone,
    vote_count: votes,
    amount,
    paystack_reference: reference,
    status: 'pending',
  });
  if (insertErr) return res.status(500).json({ error: insertErr.message });

  try {
    // Paystack mobile_money charge (M-Pesa STK push)
    const chargeRes = await axios.post(
      `${PAYSTACK_BASE}/charge`,
      {
        amount: amount * 100, // kobo/cents equivalent — Paystack expects the lowest currency unit
        email: `v${normalizedPhone.replace('+', '')}@gmail.com`,
        currency: 'KES',
        mobile_money: {
          phone: normalizedPhone,
          provider: 'mpesa',
        },
        reference,
      },
      { headers: paystackHeaders() }
    );

    res.json({
      status: 'pending',
      reference,
      message: 'STK push sent — check your phone to complete payment',
      paystack: chargeRes.data.data,
    });
  } catch (err) {
    await supabase.from('votes').update({ status: 'failed' }).eq('paystack_reference', reference);
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Payment initiation failed: ${msg}` });
  }
});

// GET /api/vote/verify/:reference — poll payment status
router.get('/verify/:reference', async (req, res) => {
  const { reference } = req.params;

  try {
    const verifyRes = await axios.get(`${PAYSTACK_BASE}/transaction/verify/${reference}`, {
      headers: paystackHeaders(),
    });

    const status = verifyRes.data.data.status; // success | failed | abandoned

    if (status === 'success') {
      const { data: vote } = await supabase
        .from('votes')
        .select('*')
        .eq('paystack_reference', reference)
        .single();

      if (vote && vote.status !== 'success') {
        await supabase.from('votes').update({ status: 'success' }).eq('id', vote.id);

        // increment nominee vote count
        const { data: nominee } = await supabase
          .from('nominees')
          .select('votes_count')
          .eq('id', vote.nominee_id)
          .single();

        await supabase
          .from('nominees')
          .update({ votes_count: (nominee?.votes_count || 0) + vote.vote_count })
          .eq('id', vote.nominee_id);
      }
    } else if (status === 'failed' || status === 'abandoned') {
      await supabase.from('votes').update({ status: 'failed' }).eq('paystack_reference', reference);
    }

    res.json({ status });
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Verification failed: ${msg}` });
  }
});

// POST /api/vote/webhook — Paystack webhook (recommended for production reliability)
router.post('/webhook', express.json({ type: '*/*' }), async (req, res) => {
  const event = req.body;

  if (event.event === 'charge.success') {
    const reference = event.data.reference;
    const { data: vote } = await supabase
      .from('votes')
      .select('*')
      .eq('paystack_reference', reference)
      .single();

    if (vote && vote.status !== 'success') {
      await supabase.from('votes').update({ status: 'success' }).eq('id', vote.id);
      const { data: nominee } = await supabase
        .from('nominees')
        .select('votes_count')
        .eq('id', vote.nominee_id)
        .single();
      await supabase
        .from('nominees')
        .update({ votes_count: (nominee?.votes_count || 0) + vote.vote_count })
        .eq('id', vote.nominee_id);
    }
  }

  res.sendStatus(200);
});

module.exports = router;
