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
    <div className="bg-white rounded-2xl shadow-sm border border-amber-100 p-6">
      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Projects &amp; Sub-sections</p>
      <p className="text-sm text-gray-500 mt-1 mb-5">
        One list for the whole platform — the ESG check-list, grievances, construction progress
        and lender access all use these names. Rename one here and it changes everywhere.
      </p>

      {msg && (
        <div className={`mb-4 px-4 py-3 rounded-xl text-sm font-semibold ${msg.type === 'success'
          ? 'bg-green-50 text-green-700 border border-green-200'
          : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      {isAdmin && (
        <div className="flex gap-2 mb-5">
          <input value={newProject} onChange={e => setNewProject(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addProject()}
            placeholder="New project name (e.g. LCCH)"
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg flex-1 max-w-sm focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
          <button onClick={addProject} disabled={busy || !newProject.trim()}
            className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47] disabled:opacity-50">
            + Add project
          </button>
        </div>
      )}

      {loading && <p className="text-sm text-gray-400">Loading…</p>}
      {!loading && projects.length === 0 && <p className="text-sm text-gray-400 italic">No projects yet.</p>}

      <div className="space-y-3">
        {projects.map(p => (
          <div key={p.id} className="border border-gray-100 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-[#1a3c5e] flex items-center justify-between">
              <span className="text-white text-sm font-bold">{p.name}</span>
              <div className="flex items-center gap-2">
                <span className="text-white/60 text-xs">
                  {(p.grv_sub_sections || []).length} sub-section{(p.grv_sub_sections || []).length !== 1 ? 's' : ''}
                </span>
                {isAdmin && (
                  <>
                    <button onClick={() => renameProject(p)}
                      className="px-2 py-0.5 text-[11px] bg-white/15 text-white rounded hover:bg-white/25">Rename</button>
                    <button onClick={() => removeProject(p)}
                      className="px-2 py-0.5 text-[11px] bg-red-500/80 text-white rounded hover:bg-red-500">Delete</button>
                  </>
                )}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="flex flex-wrap gap-2 mb-3">
                {(p.grv_sub_sections || []).length === 0 && (
                  <span className="text-xs text-gray-400 italic">No sub-sections yet.</span>
                )}
                {(p.grv_sub_sections || []).map(s => (
                  <span key={s.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-semibold text-slate-700">
                    {s.name}
                    {isAdmin && (
                      <>
                        <button onClick={() => renameSub(s)} title="Rename"
                          className="text-slate-400 hover:text-[#1a3c5e]">✎</button>
                        <button onClick={() => removeSub(s)} title="Remove"
                          className="text-slate-400 hover:text-red-600">×</button>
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
                    className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg flex-1 max-w-xs focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]" />
                  <button onClick={() => addSub(p.id)} disabled={busy || !(newSub[p.id] || '').trim()}
                    className="px-3 py-1.5 text-xs font-semibold text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-[#1a3c5e]/5 disabled:opacity-50">
                    + Sub-section
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {!isAdmin && (
        <p className="mt-4 text-xs text-gray-400">Only administrators can change this list.</p>
      )}
    </div>
  );
}
