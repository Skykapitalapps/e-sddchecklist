const express = require('express');
const path = require('path');
const supabase = require('../db');
const { requireAuth, requireAdmin, denyRoles } = require('../auth');
const router = express.Router();

const BUCKET = 'data-room';
const ALLOWED_EXT = ['.pdf', '.docx', '.xlsx', '.png', '.jpg', '.jpeg', '.kmz', '.zip'];

router.use(requireAuth);
router.use(denyRoles('auditor', 'esg_officer'));

// Files hang off the ESG check-list: a project, and optionally one item in it.
router.get('/', async (req, res) => {
  try {
    const { project_id } = req.query;
    let query = supabase
      .from('files')
      .select('*, grv_projects(name), esg_checklist_items(title)')
      .order('uploaded_at', { ascending: false });
    if (project_id) query = query.eq('esg_project_id', project_id);

    const { data, error } = await query;
    if (error) throw error;

    res.json((data || []).map((f) => {
      const { grv_projects, esg_checklist_items, ...rest } = f;
      return { ...rest, project_name: grv_projects?.name, item_title: esg_checklist_items?.title };
    }));
  } catch (err) {
    // Before scripts/create-esg-registers.sql has been run there is no link
    // between files and the check-list yet. Say so instead of a raw 500.
    if (/Could not find (the table|a relationship)/.test(String(err.message))) {
      return res.status(503).json({
        error: 'setup_required',
        message: 'Run scripts/create-esg-registers.sql in the Supabase SQL Editor to finish setting up the ESG check-list.',
      });
    }
    res.status(500).json({ error: err.message });
  }
});

// Admin requests a signed upload URL — client uploads directly to Supabase Storage
router.post('/request-upload', requireAdmin, async (req, res) => {
  try {
    const { filename, project_id } = req.body;
    if (!filename || !project_id) return res.status(400).json({ error: 'filename and project_id required' });

    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) return res.status(400).json({ error: 'File type not allowed' });

    const storedPath = `${project_id}/${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;

    const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(storedPath);
    if (error) throw error;

    res.json({ signedUrl: data.signedUrl, storedPath });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin confirms upload — saves metadata to DB
router.post('/confirm-upload', requireAdmin, async (req, res) => {
  try {
    const { storedPath, filename, project_id, item_id } = req.body;
    if (!storedPath || !filename || !project_id) {
      return res.status(400).json({ error: 'storedPath, filename, and project_id required' });
    }

    const { data, error } = await supabase.from('files').insert({
      esg_project_id: parseInt(project_id),
      esg_item_id: item_id ? parseInt(item_id) : null,
      filename,
      stored_path: storedPath,
      uploaded_by: req.user.username,
    }).select().single();
    if (error) throw error;

    res.status(201).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get a signed download URL (auth required — redirects browser to Supabase)
router.get('/:id/download', async (req, res) => {
  try {
    const { data: file, error } = await supabase
      .from('files').select('*').eq('id', req.params.id).single();
    if (error || !file) return res.status(404).json({ error: 'File not found' });

    const { data: urlData, error: urlErr } = await supabase.storage
      .from(BUCKET).createSignedUrl(file.stored_path, 300);
    if (urlErr) throw urlErr;

    res.json({ signedUrl: urlData.signedUrl, filename: file.filename });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    const { data: file, error } = await supabase
      .from('files').select('*').eq('id', req.params.id).single();
    if (error || !file) return res.status(404).json({ error: 'File not found' });

    await supabase.storage.from(BUCKET).remove([file.stored_path]);
    await supabase.from('files').delete().eq('id', req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
