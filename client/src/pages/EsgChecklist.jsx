import { useState, useEffect, useCallback } from 'react';
import api from '../api';
import MultiSelectDropdown from '../components/MultiSelectDropdown';

const STATUS_META = {
  not_started: { label: 'Not started', bg: 'bg-gray-100',  text: 'text-gray-600'  },
  in_progress: { label: 'In progress', bg: 'bg-amber-100', text: 'text-amber-700' },
  submitted:   { label: 'Submitted',   bg: 'bg-blue-100',  text: 'text-blue-700'  },
  complete:    { label: 'Complete',    bg: 'bg-green-100', text: 'text-green-700' },
  na:          { label: 'N/A',         bg: 'bg-slate-100', text: 'text-slate-400' },
};
const STATUS_ORDER = ['not_started', 'in_progress', 'submitted', 'complete', 'na'];

const PRIORITY_META = {
  high:   { label: 'High',   bg: 'bg-red-100',   text: 'text-red-700'   },
  medium: { label: 'Medium', bg: 'bg-amber-100', text: 'text-amber-700' },
  low:    { label: 'Low',    bg: 'bg-gray-100',  text: 'text-gray-500'  },
};

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';

const today = () => new Date().toISOString().slice(0, 10);

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(d) {
  return Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
}

function barColor(pct) {
  if (pct >= 80) return 'bg-green-500';
  if (pct >= 50) return 'bg-blue-500';
  if (pct >= 25) return 'bg-amber-400';
  return 'bg-red-400';
}

function KPICard({ label, value, sub, accent, bar }) {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-amber-100 overflow-hidden">
      <div className={`h-1 ${bar}`} />
      <div className="p-5">
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">{label}</p>
        <p className={`text-4xl font-black ${accent}`}>{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-1.5">{sub}</p>}
      </div>
    </div>
  );
}

function Badge({ meta }) {
  if (!meta) return <span className="text-xs text-gray-300">—</span>;
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${meta.bg} ${meta.text}`}>{meta.label}</span>;
}

function Modal({ title, subtitle, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto`}
        onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b border-gray-100">
          <p className="text-base font-black text-[#1a3c5e]">{title}</p>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, required, hint, children }) {
  return (
    <div>
      <label className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-1.5">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

// ── Add / edit an item ──────────────────────────────────────────────────────
function ItemModal({ item, projects, categories, people, onClose, onSaved }) {
  const isEdit = !!item?.id;
  const [form, setForm] = useState({
    project_id:     item?.project_id ?? '',
    sub_section_id: item?.sub_section_id ?? '',
    category:       item?.category ?? '',
    reference:      item?.reference ?? '',
    title:          item?.title ?? '',
    description:    item?.description ?? '',
    deadline:       item?.deadline ?? '',
    assigned_to:    item?.assigned_to ?? '',
    priority:       item?.priority ?? 'medium',
    status:         item?.status ?? 'not_started',
    comments:       item?.comments ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const subSections = projects.find(p => p.id === Number(form.project_id))?.sub_sections || [];

  async function save() {
    if (!form.project_id) { setError('Please choose a project.'); return; }
    if (!form.title.trim()) { setError('Please give the item a title.'); return; }
    setSaving(true); setError('');
    try {
      if (isEdit) await api.patch(`/esg-checklist/items/${item.id}`, form);
      else        await api.post('/esg-checklist/items', form);
      onSaved();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save this item.');
    }
    setSaving(false);
  }

  return (
    <Modal wide onClose={onClose}
      title={isEdit ? 'Edit item' : 'Add check-list item'}
      subtitle="An ESAP action, an ESDD request for information, a plan to produce...">
      <div className="px-6 py-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Project" required>
            <select value={form.project_id} className={inputCls}
              onChange={e => { set('project_id', e.target.value); set('sub_section_id', ''); }}>
              <option value="">Select project...</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Sub-section" hint="Leave empty if it covers the whole project.">
            <select value={form.sub_section_id ?? ''} className={inputCls}
              disabled={!subSections.length}
              onChange={e => set('sub_section_id', e.target.value)}>
              <option value="">Whole project</option>
              {subSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Category">
            <select value={form.category ?? ''} onChange={e => set('category', e.target.value)} className={inputCls}>
              <option value="">— None —</option>
              {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Reference" hint="e.g. ESAP-03, RFI-12">
            <input type="text" value={form.reference ?? ''} placeholder="Optional"
              onChange={e => set('reference', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Priority">
            <select value={form.priority} onChange={e => set('priority', e.target.value)} className={inputCls}>
              {Object.entries(PRIORITY_META).map(([v, m]) => <option key={v} value={v}>{m.label}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Item" required>
          <input type="text" value={form.title} placeholder="e.g. Prepare the Biodiversity Management Plan"
            onChange={e => { set('title', e.target.value); setError(''); }} className={inputCls} />
        </Field>

        <Field label="Description">
          <textarea rows={2} value={form.description ?? ''} placeholder="What exactly is required..."
            onChange={e => set('description', e.target.value)} className={inputCls + ' resize-y'} />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Deadline">
            <input type="date" value={form.deadline ?? ''} onChange={e => set('deadline', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Assigned to" hint="Pick a name or type any other.">
            <input type="text" list="esg-assignees" value={form.assigned_to ?? ''} placeholder="Nobody yet"
              onChange={e => set('assigned_to', e.target.value)} className={inputCls} />
            <datalist id="esg-assignees">
              {people.map(p => <option key={p.username} value={p.username} />)}
            </datalist>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={e => set('status', e.target.value)} className={inputCls}>
              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Comments">
          <textarea rows={2} value={form.comments ?? ''} placeholder="Progress notes, blockers..."
            onChange={e => set('comments', e.target.value)} className={inputCls + ' resize-y'} />
        </Field>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">
          Cancel
        </button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
          {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </Modal>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────
export default function EsgChecklist({ user }) {
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState('dashboard');
  const [projects, setProjects] = useState([]);
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [setupNeeded, setSetupNeeded] = useState(false);

  const [filters, setFilters] = useState({ project_id: '', subIds: [], cats: [], status: '', assigned_to: '', due: '' });
  const [search, setSearch] = useState('');

  const [itemModal, setItemModal] = useState(null);   // item object or {} for new
  const [confirm, setConfirm] = useState(null);       // { text, onYes }

  // Manage-tab inputs
  const [newProject, setNewProject] = useState('');
  const [newSub, setNewSub] = useState({});           // { [projectId]: name }
  const [newCategory, setNewCategory] = useState('');

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); };

  const loadStructure = useCallback(async () => {
    try {
      const [p, c, u] = await Promise.all([
        api.get('/esg-checklist/projects'),
        api.get('/esg-checklist/categories'),
        api.get('/users/assignable').catch(() => ({ data: [] })),
      ]);
      setProjects(p.data); setCategories(c.data); setPeople(u.data);
      setSetupNeeded(false);
    } catch (err) {
      if (err.response?.status === 503) setSetupNeeded(true);
      else flash('error', 'Could not load the check-list.');
    }
  }, []);

  const loadItems = useCallback(async () => {
    const params = new URLSearchParams();
    if (filters.project_id)  params.set('project_id', filters.project_id);
    if (filters.subIds.length) params.set('sub_section_id', filters.subIds.join(','));
    if (filters.cats.length) params.set('category', filters.cats.join(','));
    if (filters.status)      params.set('status', filters.status);
    if (filters.assigned_to) params.set('assigned_to', filters.assigned_to);
    if (filters.due)         params.set('due', filters.due);
    if (search)              params.set('search', search);
    try {
      const r = await api.get(`/esg-checklist/items?${params}`);
      setItems(r.data);
    } catch { /* keep whatever is on screen */ }
  }, [filters, search]);

  // loadStructure is stable; loadItems changes with the filters and re-runs.
  useEffect(() => { loadStructure().finally(() => setLoading(false)); }, [loadStructure]);
  useEffect(() => { loadItems(); }, [loadItems]);

  async function reloadAll() { await loadStructure(); await loadItems(); }

  async function quickStatus(item, status) {
    try {
      await api.patch(`/esg-checklist/items/${item.id}`, { status });
      reloadAll();
    } catch { flash('error', 'Could not update the status.'); }
  }

  async function removeItem(id) {
    try { await api.delete(`/esg-checklist/items/${id}`); flash('success', 'Item deleted.'); reloadAll(); }
    catch { flash('error', 'Could not delete the item.'); }
  }

  async function addProject() {
    if (!newProject.trim()) return;
    try {
      await api.post('/esg-checklist/projects', { name: newProject.trim() });
      setNewProject(''); flash('success', 'Project added.'); reloadAll();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not add the project.'); }
  }

  async function addSubSection(projectId) {
    const name = (newSub[projectId] || '').trim();
    if (!name) return;
    try {
      await api.post(`/esg-checklist/projects/${projectId}/sub-sections`, { name });
      setNewSub(s => ({ ...s, [projectId]: '' })); flash('success', 'Sub-section added.'); reloadAll();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not add the sub-section.'); }
  }

  async function addCategory() {
    if (!newCategory.trim()) return;
    try {
      await api.post('/esg-checklist/categories', { name: newCategory.trim() });
      setNewCategory(''); flash('success', 'Category added.'); reloadAll();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not add the category.'); }
  }

  async function renameProject(p) {
    const name = window.prompt('Rename project', p.name);
    if (!name || name.trim() === p.name) return;
    try { await api.patch(`/esg-checklist/projects/${p.id}`, { name: name.trim() }); reloadAll(); }
    catch { flash('error', 'Could not rename the project.'); }
  }

  async function renameSub(s) {
    const name = window.prompt('Rename sub-section', s.name);
    if (!name || name.trim() === s.name) return;
    try { await api.patch(`/esg-checklist/sub-sections/${s.id}`, { name: name.trim() }); reloadAll(); }
    catch { flash('error', 'Could not rename the sub-section.'); }
  }

  // ── derived ──
  const totals = projects.reduce((a, p) => ({
    total: a.total + p.total, complete: a.complete + p.complete,
    inProgress: a.inProgress + p.inProgress, overdue: a.overdue + p.overdue,
  }), { total: 0, complete: 0, inProgress: 0, overdue: 0 });
  const countedTotal = projects.reduce((n, p) => n + p.total, 0);
  const overallPct = totals.total ? Math.round((totals.complete / Math.max(totals.total, 1)) * 100) : 0;

  const dueSoon = items.filter(i => i.deadline && !i.is_overdue && i.status !== 'complete' && i.status !== 'na'
    && daysUntil(i.deadline) <= 30).length;

  const subOptions = (filters.project_id
    ? (projects.find(p => p.id === Number(filters.project_id))?.sub_sections || [])
    : projects.flatMap(p => p.sub_sections || [])
  ).map(s => ({ value: s.id, label: s.name }));

  const attention = items
    .filter(i => i.status !== 'complete' && i.status !== 'na' && i.deadline)
    .filter(i => i.is_overdue || daysUntil(i.deadline) <= 30)
    .slice(0, 8);

  const hasFilters = filters.project_id || filters.subIds.length || filters.cats.length
    || filters.status || filters.assigned_to || filters.due || search;

  function exportCSV() {
    const cols = ['reference', 'title', 'category', 'project_name', 'sub_section_name', 'assigned_to', 'deadline', 'status', 'priority', 'comments'];
    const rows = [cols.join(','), ...items.map(i => cols.map(c => JSON.stringify(i[c] ?? '')).join(','))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `esg-checklist-${today()}.csv`;
    a.click();
  }

  const TABS = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'items',     label: `Items (${items.length})` },
    { key: 'manage',    label: 'Projects & Categories' },
  ];

  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1a3c5e] tracking-tight">ESG Check-list</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              ESAP actions, ESDD requests and deliverables — with a deadline and an owner for each item
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={exportCSV}
              className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 bg-white">
              Export CSV
            </button>
            {isAdmin && (
              <button onClick={() => setItemModal({})}
                className="px-3 py-2 text-xs font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">
                + New item
              </button>
            )}
          </div>
        </div>

        {msg && (
          <div className={`px-4 py-3 rounded-xl text-sm font-semibold ${msg.type === 'success'
            ? 'bg-green-50 text-green-700 border border-green-200'
            : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {msg.text}
          </div>
        )}

        {setupNeeded && (
          <div className="px-5 py-4 rounded-xl bg-amber-50 border border-amber-300">
            <p className="text-sm font-bold text-amber-800">One setup step left</p>
            <p className="text-sm text-amber-700 mt-1">
              The check-list tables have not been created yet. Open your Supabase project, go to the
              SQL Editor, and run <code className="font-mono bg-amber-100 px-1 rounded">scripts/create-esg-checklist.sql</code>.
              Then reload this page.
            </p>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === t.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {loading && <div className="text-center py-16 text-gray-400">Loading…</div>}

        {/* ══════ DASHBOARD ══════ */}
        {!loading && tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard label="Total items"  value={countedTotal}        sub="Across all projects"  bar="bg-[#1a3c5e]" accent="text-[#1a3c5e]" />
              <KPICard label="Complete"     value={`${overallPct}%`}    sub={`${totals.complete} of ${countedTotal} done`} bar="bg-green-500" accent="text-green-600" />
              <KPICard label="Overdue"      value={totals.overdue}      sub="Past their deadline"  bar="bg-red-500"    accent="text-red-600" />
              <KPICard label="Due in 30 days" value={dueSoon}           sub="Coming up"            bar="bg-amber-400"  accent="text-amber-600" />
            </div>

            {projects.length === 0 && (
              <div className="bg-white rounded-2xl border border-amber-100 p-10 text-center">
                <p className="text-gray-500 font-semibold">No projects yet.</p>
                <p className="text-sm text-gray-400 mt-1">
                  Open <strong>Projects &amp; Categories</strong> to create your projects and their sub-sections.
                </p>
              </div>
            )}

            {projects.map(p => (
              <div key={p.id} className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-[#1a3c5e] to-[#28527a]">
                  <div>
                    <span className="text-white font-black text-base">{p.name}</span>
                    <span className="text-xs text-blue-100/80 ml-3">
                      {p.sub_sections.length} sub-section{p.sub_sections.length !== 1 ? 's' : ''} · {p.total} item{p.total !== 1 ? 's' : ''}
                      {p.overdue > 0 && <span className="ml-2 text-red-200 font-bold">{p.overdue} overdue</span>}
                    </span>
                  </div>
                  <span className="text-lg font-black text-white">{p.pct}%</span>
                </div>
                <div className="px-5 py-4">
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-4">
                    <div className={`h-full rounded-full ${barColor(p.pct)}`} style={{ width: `${p.pct}%` }} />
                  </div>
                  {p.sub_sections.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">No sub-sections yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
                      {p.sub_sections.map(s => (
                        <div key={s.id}>
                          <div className="flex justify-between mb-1">
                            <span className="text-xs font-bold text-gray-600 truncate">{s.name}</span>
                            <span className="text-xs text-gray-400 ml-2 whitespace-nowrap">
                              {s.complete}/{s.total}
                              {s.overdue > 0 && <span className="text-red-600 font-bold ml-1.5">{s.overdue} late</span>}
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${barColor(s.pct)}`} style={{ width: `${s.pct}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {attention.length > 0 && (
              <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100">
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Needs attention</p>
                </div>
                <div className="divide-y divide-gray-50">
                  {attention.map(i => (
                    <div key={i.id} className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-amber-50/30">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800 truncate">
                          {i.reference ? <span className="font-mono text-xs text-[#1a3c5e] mr-2">{i.reference}</span> : null}
                          {i.title}
                        </p>
                        <p className="text-xs text-gray-400 truncate">
                          {i.project_name}{i.sub_section_name ? ` — ${i.sub_section_name}` : ''}
                          {i.assigned_to ? ` · ${i.assigned_to}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 flex-shrink-0">
                        <span className={`text-xs font-bold ${i.is_overdue ? 'text-red-600' : 'text-amber-600'}`}>
                          {i.is_overdue ? `${Math.abs(daysUntil(i.deadline))}d late` : `in ${daysUntil(i.deadline)}d`}
                        </span>
                        <Badge meta={STATUS_META[i.status]} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════ ITEMS ══════ */}
        {!loading && tab === 'items' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm px-5 py-3.5 flex flex-wrap gap-2 items-center">
              <select value={filters.project_id} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white min-w-[150px]"
                onChange={e => setFilters(f => ({ ...f, project_id: e.target.value, subIds: [] }))}>
                <option value="">Project — All</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>

              <MultiSelectDropdown label="Sub-sections" options={subOptions} selected={filters.subIds}
                onChange={v => setFilters(f => ({ ...f, subIds: v }))}
                emptyText="No sub-sections yet." />

              <MultiSelectDropdown label="Category" options={categories.map(c => ({ value: c.name, label: c.name }))}
                selected={filters.cats} onChange={v => setFilters(f => ({ ...f, cats: v }))}
                emptyText="No categories yet." />

              <select value={filters.status} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
                <option value="">Status — All</option>
                {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </select>

              <select value={filters.assigned_to} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, assigned_to: e.target.value }))}>
                <option value="">Assignee — All</option>
                {[...new Set(items.map(i => i.assigned_to).filter(Boolean))].sort().map(a => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>

              <select value={filters.due} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, due: e.target.value }))}>
                <option value="">Deadline — Any</option>
                <option value="overdue">Overdue</option>
                <option value="soon">Due in 30 days</option>
              </select>

              <input type="text" value={search} placeholder="Search items..."
                onChange={e => setSearch(e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg flex-1 min-w-[160px]" />

              {hasFilters && (
                <button onClick={() => { setFilters({ project_id: '', subIds: [], cats: [], status: '', assigned_to: '', due: '' }); setSearch(''); }}
                  className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50">
                  Clear filters
                </button>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                      {['Ref', 'Item', 'Category', 'Project', 'Assigned to', 'Deadline', 'Status', ''].map((h, i) => (
                        <th key={i} className="px-4 py-3 text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {items.length === 0 && (
                      <tr><td colSpan={8} className="px-4 py-12 text-center text-gray-400 text-sm">
                        {hasFilters ? 'No items match these filters.'
                          : isAdmin ? 'No items yet. Use "+ New item" to add the first one.' : 'No items yet.'}
                      </td></tr>
                    )}
                    {items.map(i => (
                      <tr key={i.id} className="hover:bg-amber-50/20">
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#1a3c5e] whitespace-nowrap">{i.reference || '—'}</td>
                        <td className="px-4 py-3">
                          <p className="text-sm font-semibold text-gray-800">{i.title}</p>
                          {i.description && <p className="text-xs text-gray-400 max-w-[340px] truncate">{i.description}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{i.category || '—'}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {i.project_name}{i.sub_section_name ? <span className="text-gray-400"> — {i.sub_section_name}</span> : ''}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">{i.assigned_to || <span className="text-gray-300">Unassigned</span>}</td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={i.is_overdue ? 'text-red-600 font-bold' : 'text-gray-600'}>{fmtDate(i.deadline)}</span>
                          {i.is_overdue && <span className="ml-1.5 text-[10px] font-bold text-red-600">LATE</span>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isAdmin ? (
                            <select value={i.status} onChange={e => quickStatus(i, e.target.value)}
                              className={`px-2 py-1 rounded-full text-xs font-semibold border-0 cursor-pointer ${STATUS_META[i.status]?.bg} ${STATUS_META[i.status]?.text}`}>
                              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                            </select>
                          ) : <Badge meta={STATUS_META[i.status]} />}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {isAdmin && (
                            <div className="flex gap-1.5">
                              <button onClick={() => setItemModal(i)}
                                className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Edit</button>
                              <button onClick={() => setConfirm({ text: `Delete "${i.title}"?`, onYes: () => removeItem(i.id) })}
                                className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100">Del</button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══════ MANAGE ══════ */}
        {!loading && tab === 'manage' && (
          <div className="space-y-5">
            {!isAdmin && (
              <p className="text-sm text-gray-500 bg-white border border-amber-100 rounded-xl px-4 py-3">
                Only administrators can change projects, sub-sections and categories.
              </p>
            )}

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-4">Projects &amp; sub-sections</p>

              {isAdmin && (
                <div className="flex gap-2 mb-5">
                  <input value={newProject} onChange={e => setNewProject(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && addProject()}
                    placeholder="New project name (e.g. LCCH)"
                    className="px-3 py-2 text-sm border border-gray-200 rounded-lg flex-1 max-w-sm" />
                  <button onClick={addProject}
                    className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">
                    + Add project
                  </button>
                </div>
              )}

              {projects.length === 0 && <p className="text-sm text-gray-400 italic">No projects yet.</p>}

              <div className="space-y-3">
                {projects.map(p => (
                  <div key={p.id} className="border border-gray-100 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#1a3c5e] flex items-center justify-between">
                      <span className="text-white text-sm font-bold">{p.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-white/60 text-xs">{p.total} item{p.total !== 1 ? 's' : ''}</span>
                        {isAdmin && (
                          <>
                            <button onClick={() => renameProject(p)}
                              className="px-2 py-0.5 text-[11px] bg-white/15 text-white rounded hover:bg-white/25">Rename</button>
                            <button onClick={() => setConfirm({
                              text: `Delete "${p.name}"? Its ${p.sub_sections.length} sub-section(s) and ${p.total} item(s) will be deleted too.`,
                              onYes: async () => {
                                try { await api.delete(`/esg-checklist/projects/${p.id}`); flash('success', 'Project deleted.'); reloadAll(); }
                                catch { flash('error', 'Could not delete the project.'); }
                              },
                            })}
                              className="px-2 py-0.5 text-[11px] bg-red-500/80 text-white rounded hover:bg-red-500">Delete</button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex flex-wrap gap-2 mb-3">
                        {p.sub_sections.length === 0 && <span className="text-xs text-gray-400 italic">No sub-sections yet.</span>}
                        {p.sub_sections.map(s => (
                          <span key={s.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-semibold text-slate-700">
                            {s.name}
                            <span className="text-slate-400 font-normal">{s.total}</span>
                            {isAdmin && (
                              <>
                                <button onClick={() => renameSub(s)} className="text-slate-400 hover:text-[#1a3c5e]" title="Rename">✎</button>
                                <button title="Remove"
                                  onClick={() => setConfirm({
                                    text: `Remove sub-section "${s.name}"? Its ${s.total} item(s) stay in ${p.name} but lose the sub-section.`,
                                    onYes: async () => {
                                      try { await api.delete(`/esg-checklist/sub-sections/${s.id}`); flash('success', 'Sub-section removed.'); reloadAll(); }
                                      catch { flash('error', 'Could not remove the sub-section.'); }
                                    },
                                  })}
                                  className="text-slate-400 hover:text-red-600">×</button>
                              </>
                            )}
                          </span>
                        ))}
                      </div>
                      {isAdmin && (
                        <div className="flex gap-2">
                          <input value={newSub[p.id] || ''} onChange={e => setNewSub(s => ({ ...s, [p.id]: e.target.value }))}
                            onKeyDown={e => e.key === 'Enter' && addSubSection(p.id)}
                            placeholder="New sub-section (e.g. Section 3)"
                            className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg flex-1 max-w-xs" />
                          <button onClick={() => addSubSection(p.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-[#1a3c5e]/5">
                            + Sub-section
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-1">Item categories</p>
              <p className="text-xs text-gray-400 mb-4">What an item belongs to — an ESAP action, an ESDD request for information, and so on.</p>
              <div className="flex flex-wrap gap-2 mb-4">
                {categories.map(c => (
                  <span key={c.id} className="inline-flex items-center gap-2 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-[#1a3c5e]">
                    {c.name}
                    {isAdmin && (
                      <button onClick={() => setConfirm({
                        text: `Remove the category "${c.name}"? Items already using it keep the label.`,
                        onYes: async () => {
                          try { await api.delete(`/esg-checklist/categories/${c.id}`); reloadAll(); }
                          catch { flash('error', 'Could not remove the category.'); }
                        },
                      })} className="text-amber-500 hover:text-red-600">×</button>
                    )}
                  </span>
                ))}
                {categories.length === 0 && <span className="text-xs text-gray-400 italic">No categories yet.</span>}
              </div>
              {isAdmin && (
                <div className="flex gap-2">
                  <input value={newCategory} onChange={e => setNewCategory(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && addCategory()}
                    placeholder="New category (e.g. Lender covenant)"
                    className="px-3 py-2 text-sm border border-gray-200 rounded-lg flex-1 max-w-sm" />
                  <button onClick={addCategory}
                    className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">
                    + Add category
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {itemModal && (
        <ItemModal item={itemModal.id ? itemModal : null} projects={projects} categories={categories} people={people}
          onClose={() => setItemModal(null)} onSaved={reloadAll} />
      )}

      {confirm && (
        <Modal title="Please confirm" onClose={() => setConfirm(null)}>
          <div className="px-6 py-5"><p className="text-sm text-gray-700">{confirm.text}</p></div>
          <div className="px-6 pb-5 flex gap-3 justify-end">
            <button onClick={() => setConfirm(null)}
              className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
            <button onClick={() => { confirm.onYes(); setConfirm(null); }}
              className="px-4 py-2 text-sm font-bold bg-red-600 text-white rounded-xl hover:bg-red-700">Yes, do it</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
