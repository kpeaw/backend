const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

// POST /api/webhook — single Paystack webhook URL for votes, nomination applications, and coffee support.
// Paystack only supports one webhook URL per account, so this inspects the reference prefix
// (KPEA-APP-... for applications, KPEA-COFFEE-... for coffee support, KPEA-... for votes) and updates the right table.
router.post('/', express.json({ type: '*/*' }), async (req, res) => {
  const event = req.body;

  if (event.event === 'charge.success') {
    const reference = event.data.reference || '';

    if (reference.startsWith('KPEA-APP-')) {
      // Nomination application payment
      await supabase
        .from('nomination_applications')
        .update({ payment_status: 'success' })
        .eq('paystack_reference', reference)
        .neq('payment_status', 'success');
    } else if (reference.startsWith('KPEA-COFFEE-')) {
      // Coffee support payment
      await supabase
        .from('coffee_support')
        .update({ status: 'success' })
        .eq('paystack_reference', reference)
        .neq('status', 'success');
    } else if (reference.startsWith('KPEA-')) {
      // Vote payment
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
  }

  res.sendStatus(200);
});

module.exports = router;
