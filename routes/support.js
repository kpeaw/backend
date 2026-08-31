const express = require('express');
const router = express.Router();
const axios = require('axios');
const supabase = require('../lib/supabase');

const PAYSTACK_BASE = 'https://api.paystack.co';
const COFFEE_PRICE_KSH = 100;

function paystackHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json',
  };
}

function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, '');
  let national;
  if (digits.startsWith('254') && digits.length === 12) national = digits;
  else if (digits.startsWith('0') && digits.length === 10) national = `254${digits.slice(1)}`;
  else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) national = `254${digits}`;
  else national = digits;
  return `+${national}`;
}

// POST /api/support — buy N cups of coffee, initiate STK push
// body: { cups, phone, supporter_name }
router.post('/', async (req, res) => {
  const { cups, phone, supporter_name } = req.body;
  const cupCount = parseInt(cups, 10) || 1;

  if (!phone || cupCount < 1) {
    return res.status(400).json({ error: 'phone and cups (>=1) are required' });
  }

  const normalizedPhone = normalizePhone(phone);
  if (!/^\+254(7|1)\d{8}$/.test(normalizedPhone)) {
    return res.status(400).json({ error: 'Invalid phone number format' });
  }

  const amount = cupCount * COFFEE_PRICE_KSH;
  const reference = `KPEA-COFFEE-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const { error: insertErr } = await supabase.from('coffee_support').insert({
    cups: cupCount,
    amount,
    phone: normalizedPhone,
    supporter_name: supporter_name || null,
    paystack_reference: reference,
    status: 'pending',
  });
  if (insertErr) return res.status(500).json({ error: insertErr.message });

  try {
    const chargeRes = await axios.post(
      `${PAYSTACK_BASE}/charge`,
      {
        amount: amount * 100,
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
    await supabase.from('coffee_support').update({ status: 'failed' }).eq('paystack_reference', reference);
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Payment initiation failed: ${msg}` });
  }
});

// GET /api/support/verify/:reference
router.get('/verify/:reference', async (req, res) => {
  const { reference } = req.params;

  try {
    const verifyRes = await axios.get(`${PAYSTACK_BASE}/transaction/verify/${reference}`, {
      headers: paystackHeaders(),
    });

    const status = verifyRes.data.data.status;

    if (status === 'success') {
      await supabase
        .from('coffee_support')
        .update({ status: 'success' })
        .eq('paystack_reference', reference)
        .neq('status', 'success');
    } else if (status === 'failed' || status === 'abandoned') {
      await supabase.from('coffee_support').update({ status: 'failed' }).eq('paystack_reference', reference);
    }

    res.json({ status });
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Verification failed: ${msg}` });
  }
});

module.exports = router;
