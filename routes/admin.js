const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../lib/supabase');
const { requireAdmin } = require('../lib/auth');

// POST /api/admin/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });

  const { data: admin, error } = await supabase
    .from('admins')
    .select('*')
    .eq('email', email)
    .single();

  if (error || !admin) return res.status(401).json({ error: 'Invalid credentials' });

  const valid = await bcrypt.compare(password, admin.password_hash);
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

  const token = jwt.sign({ id: admin.id, email: admin.email }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });
  res.json({ token });
});

// --- Categories CRUD ---
router.post('/categories', requireAdmin, async (req, res) => {
  const { name, slug, sort_order } = req.body;
  const { data, error } = await supabase
    .from('categories')
    .insert({ name, slug, sort_order })
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.put('/categories/:id', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('categories')
    .update(req.body)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.delete('/categories/:id', requireAdmin, async (req, res) => {
  const { error } = await supabase.from('categories').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// --- Nominees CRUD ---
router.post('/nominees', requireAdmin, async (req, res) => {
  const { category_id, full_name, photo_url, description } = req.body;
  const { data, error } = await supabase
    .from('nominees')
    .insert({ category_id, full_name, photo_url, description })
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.put('/nominees/:id', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('nominees')
    .update(req.body)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.delete('/nominees/:id', requireAdmin, async (req, res) => {
  const { error } = await supabase.from('nominees').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// POST /api/admin/nominees/:id/add-votes — manually credit votes (e.g. failed STK push, cash payment, correction)
// body: { votes, note }
router.post('/nominees/:id/add-votes', requireAdmin, async (req, res) => {
  const { votes, note } = req.body;
  const voteCount = parseInt(votes, 10);

  if (!voteCount || voteCount === 0) {
    return res.status(400).json({ error: 'votes must be a non-zero number' });
  }

  const { data: nominee, error: nomErr } = await supabase
    .from('nominees')
    .select('id, category_id, votes_count')
    .eq('id', req.params.id)
    .single();

  if (nomErr || !nominee) return res.status(404).json({ error: 'Nominee not found' });

  const newTotal = (nominee.votes_count || 0) + voteCount;
  if (newTotal < 0) return res.status(400).json({ error: 'Cannot reduce votes below 0' });

  const { error: updateErr } = await supabase
    .from('nominees')
    .update({ votes_count: newTotal })
    .eq('id', nominee.id);
  if (updateErr) return res.status(500).json({ error: updateErr.message });

  // log it in votes table for the audit trail, amount 0 since no payment was taken
  const { error: logErr } = await supabase.from('votes').insert({
    nominee_id: nominee.id,
    category_id: nominee.category_id,
    phone: 'ADMIN-MANUAL',
    vote_count: voteCount,
    amount: 0,
    paystack_reference: `MANUAL-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    status: note ? `manual: ${note}` : 'manual',
  });
  if (logErr) console.error('Failed to log manual vote entry:', logErr.message);

  res.json({ success: true, new_votes_count: newTotal });
});

// --- Votes / revenue ---
router.get('/votes', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('votes')
    .select('*, nominees(full_name), categories(name)')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.get('/revenue', requireAdmin, async (req, res) => {
  const { data: voteData, error: voteErr } = await supabase.from('votes').select('amount, status').eq('status', 'success');
  if (voteErr) return res.status(500).json({ error: voteErr.message });

  const { data: coffeeData, error: coffeeErr } = await supabase
    .from('coffee_support')
    .select('amount, status')
    .eq('status', 'success');
  if (coffeeErr) return res.status(500).json({ error: coffeeErr.message });

  const voteTotal = voteData.reduce((sum, v) => sum + v.amount, 0);
  const coffeeTotal = coffeeData.reduce((sum, c) => sum + c.amount, 0);

  res.json({
    total_revenue_ksh: voteTotal + coffeeTotal,
    vote_revenue_ksh: voteTotal,
    coffee_revenue_ksh: coffeeTotal,
    successful_votes: voteData.length,
    successful_coffee_orders: coffeeData.length,
  });
});

// --- Coffee support ---
router.get('/support', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('coffee_support')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// --- Settings (open/close voting, deadline) ---
router.put('/settings/voting-status', requireAdmin, async (req, res) => {
  const { voting_open } = req.body; // boolean
  const { error } = await supabase
    .from('settings')
    .update({ value: String(!!voting_open) })
    .eq('key', 'voting_open');
  if (error) return res.status(500).json({ error: error.message });
  res.json({ voting_open: !!voting_open });
});

// PUT /api/admin/settings/voting-deadline — body: { deadline: ISOString | null }
router.put('/settings/voting-deadline', requireAdmin, async (req, res) => {
  const { deadline } = req.body;

  if (deadline !== null && isNaN(Date.parse(deadline))) {
    return res.status(400).json({ error: 'deadline must be a valid date/time or null' });
  }

  const { error } = await supabase
    .from('settings')
    .upsert({ key: 'voting_deadline', value: deadline }, { onConflict: 'key' });
  if (error) return res.status(500).json({ error: error.message });
  res.json({ deadline });
});

// --- Nomination applications ---
router.get('/applications', requireAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('nomination_applications')
    .select('*, categories(name)')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// POST /api/admin/applications/:id/accept — creates a nominee from the application
router.post('/applications/:id/accept', requireAdmin, async (req, res) => {
  const { data: app, error: appErr } = await supabase
    .from('nomination_applications')
    .select('*')
    .eq('id', req.params.id)
    .single();
  if (appErr || !app) return res.status(404).json({ error: 'Application not found' });

  if (app.payment_status !== 'success') {
    return res.status(400).json({ error: 'Cannot accept an application whose payment has not succeeded' });
  }

  const descriptionParts = [];
  if (app.facebook_url) descriptionParts.push(`Facebook: ${app.facebook_url}`);
  if (app.email) descriptionParts.push(`Email: ${app.email}`);
  descriptionParts.push(`WhatsApp: ${app.whatsapp}`);

  const { data: nominee, error: nomErr } = await supabase
    .from('nominees')
    .insert({
      category_id: app.category_id,
      full_name: app.full_name,
      description: descriptionParts.join(' | '),
    })
    .select()
    .single();
  if (nomErr) return res.status(500).json({ error: nomErr.message });

  const { error: updateErr } = await supabase
    .from('nomination_applications')
    .update({ review_status: 'accepted' })
    .eq('id', app.id);
  if (updateErr) return res.status(500).json({ error: updateErr.message });

  res.json({ success: true, nominee });
});

// POST /api/admin/applications/:id/reject
router.post('/applications/:id/reject', requireAdmin, async (req, res) => {
  const { note } = req.body;
  const { error } = await supabase
    .from('nomination_applications')
    .update({ review_status: 'rejected', admin_note: note || null })
    .eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

module.exports = router;
