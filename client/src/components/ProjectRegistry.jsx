import { useState, useEffect, useCallback } from 'react';
import api from '../api';

/**
 * The one list of projects and sub-sections used by the whole app — the ESG
 * check-list, grievances, construction and lender scoping all read it.
 * Rendered in Settings and on the grievance settings page so there is a single
 * implementation rather than one per screen.
 */
export default function ProjectRegistry({ user }) {
  const isAdmin = user?.role === 'admin';
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [newProject, setNewProject] = useState('');
  const [newSub, setNewSub] = useState({});
  const [busy, setBusy] = useState(false);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 5000); };

  const load = useCallback(async () => {
    try {
      const r = await api.get('/projects');
      setProjects(r.data);
    } catch { flash('error', 'Could not load the project list.'); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(fn, okMsg) {
    setBusy(true);
    try { await fn(); if (okMsg) flash('success', okMsg); await load(); }
    catch (err) { flash('error', err.response?.data?.error || 'That did not work.'); }
    setBusy(false);
  }

  const addProject = () => newProject.trim() && run(
    () => api.post('/projects', { name: newProject.trim() }).then(() => setNewProject('')),
    'Project added.');

  const addSub = (pid) => (newSub[pid] || '').trim() && run(
    () => api.post(`/projects/${pid}/sub-sections`, { name: newSub[pid].trim() })
      .then(() => setNewSub(s => ({ ...s, [pid]: '' }))),
    'Sub-section added.');

  function renameProject(p) {
    const name = window.prompt('Rename project', p.name);
    if (name && name.trim() && name.trim() !== p.name) {
      run(() => api.patch(`/projects/${p.id}`, { name: name.trim() }), 'Project renamed.');
    }
  }

  function renameSub(s) {
    const name = window.prompt('Rename sub-section', s.name);
    if (name && name.trim() && name.trim() !== s.name) {
      run(() => api.patch(`/projects/sub-sections/${s.id}`, { name: name.trim() }), 'Sub-section renamed.');
    }
  }

  function removeProject(p) {
    if (!window.confirm(`Delete the project "${p.name}"? This is refused if anything still uses it.`)) return;
    run(() => api.delete(`/projects/${p.id}`), 'Project deleted.');
  }

  function removeSub(s) {
    if (!window.confirm(`Remove the sub-section "${s.name}"? This is refused if anything still uses it.`)) return;
    run(() => api.delete(`/projects/sub-sections/${s.id}`), 'Sub-section removed.');
  }

  return (
    <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
      <p className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em]">Projects &amp; Sub-sections</p>
      <p className="text-[13px] leading-relaxed text-[#74777C] mt-1.5 mb-5">
        One list for the whole platform — the ESG check-list, grievances, construction progress
        and lender access all use these names. Rename one here and it changes everywhere.
      </p>

      {msg && (
        <div className={`mb-4 flex items-center gap-2 px-4 py-3 rounded-xl text-[13px] font-medium ${msg.type === 'success'
          ? 'bg-[#ecfdf5] text-[#10b981] border border-[#a7f3d0]'
          : 'bg-[#fee2e2] text-[#dc2626] border border-[#fecaca]'}`}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${msg.type === 'success' ? 'bg-[#10b981]' : 'bg-[#ef4444]'}`} />
          {msg.text}
        </div>
      )}

      {isAdmin && (
        <div className="flex gap-2 mb-5">
          <input value={newProject} onChange={e => setNewProject(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addProject()}
            placeholder="New project name (e.g. LCCH)"
            className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 flex-1 max-w-sm" />
          <button onClick={addProject} disabled={busy || !newProject.trim()}
            className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
            + Add project
          </button>
        </div>
      )}

      {loading && <p className="text-[13px] text-[#8c826e]">Loading…</p>}
      {!loading && projects.length === 0 && <p className="text-[13px] text-[#8c826e] italic">No projects yet.</p>}

      <div className="space-y-4">
        {projects.map(p => (
          <div key={p.id} className="border border-[#ebdcc0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#152238] flex items-center justify-between">
              <span className="text-white text-[13px] font-semibold tracking-[-0.01em]">{p.name}</span>
              <div className="flex items-center gap-2">
                <span className="text-white/70 text-[11.5px] tabular-nums">
                  {(p.grv_sub_sections || []).length} sub-section{(p.grv_sub_sections || []).length !== 1 ? 's' : ''}
                </span>
                {isAdmin && (
                  <>
                    <button onClick={() => renameProject(p)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-white/10 text-white rounded-md ring-1 ring-inset ring-white/20 transition hover:bg-white/20">Rename</button>
                    <button onClick={() => removeProject(p)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-[#ef4444]/90 text-white rounded-md transition hover:bg-[#ef4444]">Delete</button>
                  </>
                )}
              </div>
            </div>
            <div className="px-4 py-3.5 bg-white">
              <div className="flex flex-wrap gap-2 mb-3.5">
                {(p.grv_sub_sections || []).length === 0 && (
                  <span className="text-[12px] text-[#8c826e] italic">No sub-sections yet.</span>
                )}
                {(p.grv_sub_sections || []).map(s => (
                  <span key={s.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#faf3e0] rounded-lg text-[12px] font-medium text-[#1E1C10] ring-1 ring-inset ring-[#ebdcc0]">
                    {s.name}
                    {isAdmin && (
                      <>
                        <button onClick={() => renameSub(s)} title="Rename"
                          className="text-[#8c826e] leading-none transition hover:text-[#152238]">✎</button>
                        <button onClick={() => removeSub(s)} title="Remove"
                          className="text-[#8c826e] leading-none transition hover:text-[#dc2626]">×</button>
                      </>
                    )}
                  </span>
                ))}
              </div>
              {isAdmin && (
                <div className="flex gap-2">
                  <input value={newSub[p.id] || ''} onChange={e => setNewSub(s => ({ ...s, [p.id]: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && addSub(p.id)}
                    placeholder="New sub-section (e.g. Section 3a)"
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-1.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 flex-1 max-w-xs" />
                  <button onClick={() => addSub(p.id)} disabled={busy || !(newSub[p.id] || '').trim()}
                    className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-1.5 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] disabled:opacity-50">
                    + Sub-section
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {!isAdmin && (
        <p className="mt-5 text-[12px] text-[#8c826e]">Only administrators can change this list.</p>
      )}
    </div>
  );
}
