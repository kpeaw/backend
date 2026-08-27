const express = require('express');
const router = express.Router();
const axios = require('axios');
const supabase = require('../lib/supabase');

const PAYSTACK_BASE = 'https://api.paystack.co';
const APPLICATION_FEE_KSH = 500;

function paystackHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    'Content-Type': 'application/json',
  };
}

// Normalize any Kenyan phone input into +2547XXXXXXXX / +2541XXXXXXXX (Paystack M-PESA format)
function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, '');
  let national;
  if (digits.startsWith('254') && digits.length === 12) national = digits;
  else if (digits.startsWith('0') && digits.length === 10) national = `254${digits.slice(1)}`;
  else if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) national = `254${digits}`;
  else national = digits;
  return `+${national}`;
}

// POST /api/applications — submit a nomination application, initiate STK push for the KSh 500 fee
// body: { category_id, full_name, facebook_url, email, whatsapp, mpesa_phone }
router.post('/', async (req, res) => {
  const { category_id, full_name, facebook_url, email, whatsapp, mpesa_phone } = req.body;

  if (!category_id || !full_name || !whatsapp || !mpesa_phone) {
    return res.status(400).json({ error: 'category_id, full_name, whatsapp and mpesa_phone are required' });
  }

  const normalizedMpesa = normalizePhone(mpesa_phone);
  if (!/^\+254(7|1)\d{8}$/.test(normalizedMpesa)) {
    return res.status(400).json({ error: 'Invalid M-Pesa phone number format' });
  }

  const { data: category, error: catErr } = await supabase
    .from('categories')
    .select('id, name')
    .eq('id', category_id)
    .single();
  if (catErr || !category) return res.status(404).json({ error: 'Category not found' });

  const reference = `KPEA-APP-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const { data: application, error: insertErr } = await supabase
    .from('nomination_applications')
    .insert({
      category_id,
      full_name,
      facebook_url: facebook_url || null,
      email: email || null,
      whatsapp,
      mpesa_phone: normalizedMpesa,
      amount: APPLICATION_FEE_KSH,
      paystack_reference: reference,
      payment_status: 'pending',
      review_status: 'pending',
    })
    .select()
    .single();
  if (insertErr) return res.status(500).json({ error: insertErr.message });

  try {
    const chargeRes = await axios.post(
      `${PAYSTACK_BASE}/charge`,
      {
        amount: APPLICATION_FEE_KSH * 100,
        email: `v${normalizedMpesa.replace('+', '')}@gmail.com`,
        currency: 'KES',
        mobile_money: {
          phone: normalizedMpesa,
          provider: 'mpesa',
        },
        reference,
      },
      { headers: paystackHeaders() }
    );

    res.json({
      status: 'pending',
      reference,
      application_id: application.id,
      message: 'STK push sent — check your phone to complete the KSh 500 application fee',
      paystack: chargeRes.data.data,
    });
  } catch (err) {
    await supabase
      .from('nomination_applications')
      .update({ payment_status: 'failed' })
      .eq('paystack_reference', reference);
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Payment initiation failed: ${msg}` });
  }
});

// GET /api/applications/verify/:reference — poll payment status
router.get('/verify/:reference', async (req, res) => {
  const { reference } = req.params;

  try {
    const verifyRes = await axios.get(`${PAYSTACK_BASE}/transaction/verify/${reference}`, {
      headers: paystackHeaders(),
    });

    const status = verifyRes.data.data.status;

    if (status === 'success') {
      await supabase
        .from('nomination_applications')
        .update({ payment_status: 'success' })
        .eq('paystack_reference', reference)
        .neq('payment_status', 'success');
    } else if (status === 'failed' || status === 'abandoned') {
      await supabase
        .from('nomination_applications')
        .update({ payment_status: 'failed' })
        .eq('paystack_reference', reference);
    }

    res.json({ status });
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    res.status(502).json({ error: `Verification failed: ${msg}` });
  }
});

module.exports = router;
