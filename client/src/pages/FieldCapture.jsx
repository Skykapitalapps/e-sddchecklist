import { useState, useEffect, useCallback } from 'react';
import api from '../api';
import FeatureComments from '../components/FeatureComments';

// Role → fixed ESG category & pin colour (must match server/routes/map.js)
const ROLE_CATEGORY = {
  consultant_env:      { category: 'Environmental',    color: '#22c55e' },
  consultant_social:   { category: 'Social',           color: '#3b82f6' },
  consultant_heritage: { category: 'Cultural Heritage', color: '#f59e0b' },
  consultant_hs:       { category: 'Health & Safety',  color: '#ef4444' },
};

function fmtDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function FieldCapture({ user }) {
  const cat = ROLE_CATEGORY[user?.role] || { category: 'Other', color: '#9ca3af' };

  const [projects, setProjects] = useState([]);
  const [project, setProject] = useState('');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState(null); // [lng, lat]
  const [accuracy, setAccuracy] = useState(null);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [mine, setMine] = useState([]);
  const [expanded, setExpanded] = useState(null);

  const loadMine = useCallback(async () => {
    try {
      const r = await api.get('/map');
      setMine(r.data.filter(f => f.type === 'extraction' && f.created_by === user?.username)
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')));
    } catch {}
  }, [user]);

  useEffect(() => {
    api.get('/construction/structure')
      .then(r => { const p = r.data.projects || []; setProjects(p); setProject(s => s || p[0] || ''); })
      .catch(() => {});
    loadMine();
  }, [loadMine]);

  function flash(type, text) { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); }

  function useMyLocation() {
    if (!navigator.geolocation) { flash('error', 'This device has no location support.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords([pos.coords.longitude, pos.coords.latitude]);
        setAccuracy(Math.round(pos.coords.accuracy));
        setLocating(false);
        flash('success', 'Location captured.');
      },
      (err) => {
        setLocating(false);
        flash('error', err.code === 1 ? 'Location permission denied. Allow it in your browser settings.' : 'Could not get your location. Try again outdoors.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function submit() {
    if (!project) { flash('error', 'Select a project.'); return; }
    if (!coords) { flash('error', 'Capture your location first.'); return; }
    if (!name.trim()) { flash('error', 'Give the point a short name.'); return; }
    setSaving(true);
    try {
      // Server forces category/colour by role; we send them too for older clients.
      await api.post('/map', {
        project, type: 'extraction', name: name.trim(),
        category: cat.category, color: cat.color, notes: notes.trim() || null,
        coordinates: coords,
      });
      flash('success', '✓ Extraction submitted.');
      setName(''); setNotes(''); setCoords(null); setAccuracy(null);
      loadMine();
    } catch { flash('error', 'Could not submit. Check your connection and try again.'); }
    setSaving(false);
  }

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#faf3e0] px-4 py-6">
      <div className="max-w-md mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-lg font-semibold" style={{ background: cat.color }}>📍</span>
          <div>
            <h1 className="text-[19px] font-semibold tracking-[-0.01em] text-[#1E1C10] leading-tight">Capture Extraction</h1>
            <p className="text-[12px] font-medium" style={{ color: cat.color }}>{cat.category} Consultant</p>
          </div>
        </div>

        {msg && (
          <div className={`mb-5 flex items-center gap-2 px-4 py-3 rounded-xl text-[13px] font-medium ${msg.type === 'success' ? 'bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]' : 'bg-[#fee2e2] text-[#dc2626] border border-[#fecaca]'}`}>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${msg.type === 'success' ? 'bg-[#10b981]' : 'bg-[#ef4444]'}`} />
            {msg.text}
          </div>
        )}

        {/* Capture card */}
        <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-5 sm:p-6 space-y-5">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Project</label>
            <select value={project} onChange={e => setProject(e.target.value)}
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-3 text-[14px] text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
              {projects.length === 0 && <option value="">Loading…</option>}
              {projects.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* Location */}
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Location</label>
            <button onClick={useMyLocation} disabled={locating}
              className="w-full rounded-lg px-4 py-3.5 text-[14px] font-semibold text-white shadow-sm transition disabled:opacity-60"
              style={{ background: cat.color }}>
              {locating ? 'Getting your location…' : '📍 Use my current location'}
            </button>
            {coords && (
              <div className="mt-2.5 text-center text-[12px] text-[#1E1C10] tabular-nums">
                ✓ {coords[1].toFixed(6)}, {coords[0].toFixed(6)}{accuracy != null && <span className="text-[#8c826e]"> · ±{accuracy}m</span>}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Name / what is it</label>
            <input value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Sacred grove near km 14"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-3 text-[14px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Notes (optional)</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3}
              placeholder="Observation details…"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-3 text-[14px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>

          <button onClick={submit} disabled={saving || !coords}
            className="w-full rounded-lg bg-[#152238] px-4 py-3.5 text-[14px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
            {saving ? 'Submitting…' : 'Submit extraction'}
          </button>
        </div>

        {/* My recent submissions */}
        <div className="mt-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-2.5 tabular-nums">My recent submissions ({mine.length})</p>
          {mine.length === 0 ? (
            <p className="text-[13px] text-[#74777C]">None yet. Capture your first point above.</p>
          ) : (
            <div className="space-y-2.5">
              {mine.slice(0, 20).map(f => (
                <div key={f.id} className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: f.color || cat.color }} />
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-[#1E1C10] truncate">{f.name}</p>
                      <p className="text-[11px] text-[#8c826e] tabular-nums">{f.project} · {f.coordinates[1].toFixed(5)}, {f.coordinates[0].toFixed(5)} · {fmtDateTime(f.created_at)}</p>
                    </div>
                    <button onClick={() => setExpanded(expanded === f.id ? null : f.id)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#d9ccb2] bg-white px-3.5 text-[12px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] flex-shrink-0">
                      💬 {expanded === f.id ? 'Hide' : 'Details'}
                    </button>
                  </div>
                  {expanded === f.id && (
                    <div className="mt-3 pt-3 border-t border-[#e5dcbf]">
                      <FeatureComments featureId={f.id} user={user} compact />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
