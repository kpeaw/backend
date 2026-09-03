const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');

// GET /api/categories
router.get('/categories', async (req, res) => {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('active', true)
    .order('sort_order', { ascending: true });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/nominees?category_id=...
router.get('/nominees', async (req, res) => {
  const { category_id } = req.query;
  let query = supabase.from('nominees').select('*').eq('active', true);
  if (category_id) query = query.eq('category_id', category_id);

  const { data, error } = await query.order('votes_count', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/results — public live vote counts per category
router.get('/results', async (req, res) => {
  const { data: categories, error: catErr } = await supabase
    .from('categories')
    .select('id, name, slug')
    .eq('active', true)
    .order('sort_order', { ascending: true });

  if (catErr) return res.status(500).json({ error: catErr.message });

  const { data: nominees, error: nomErr } = await supabase
    .from('nominees')
    .select('id, category_id, full_name, photo_url, votes_count')
    .eq('active', true)
    .order('votes_count', { ascending: false });

  if (nomErr) return res.status(500).json({ error: nomErr.message });

  const results = categories.map((cat) => ({
    ...cat,
    nominees: nominees.filter((n) => n.category_id === cat.id),
  }));

  res.json(results);
});

// GET /api/settings/voting-status
router.get('/settings/voting-status', async (req, res) => {
  const { data, error } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'voting_open')
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.json({ voting_open: data.value === 'true' });
});

// GET /api/settings/voting-deadline — returns the deadline as an ISO string, or null if not set
router.get('/settings/voting-deadline', async (req, res) => {
  const { data, error } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'voting_deadline')
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  res.json({ deadline: data?.value || null });
});

module.exports = router;
