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
    expiresIn: '12h',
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
  const { data, error } = await supabase.from('votes').select('amount, status').eq('status', 'success');
  if (error) return res.status(500).json({ error: error.message });
  const total = data.reduce((sum, v) => sum + v.amount, 0);
  res.json({ total_revenue_ksh: total, successful_votes: data.length });
});

// --- Settings (open/close voting) ---
router.put('/settings/voting-status', requireAdmin, async (req, res) => {
  const { voting_open } = req.body; // boolean
  const { error } = await supabase
    .from('settings')
    .update({ value: String(!!voting_open) })
    .eq('key', 'voting_open');
  if (error) return res.status(500).json({ error: error.message });
  res.json({ voting_open: !!voting_open });
});

module.exports = router;
