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
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';
const cellCls  = 'px-2 py-1 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-[#1a3c5e]';

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const daysUntil = d => Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);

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

function Assignees({ names }) {
  if (!names?.length) return <span className="text-xs text-gray-300">Nobody assigned</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {names.slice(0, 4).map(n => (
        <span key={n} className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[11px] font-medium">{n.split('@')[0]}</span>
      ))}
      {names.length > 4 && <span className="text-[11px] text-gray-400">+{names.length - 4}</span>}
    </div>
  );
}

// ── Create / edit an ESAP ───────────────────────────────────────────────────
function RegisterModal({ register, projects, types, onClose, onSaved }) {
  const isEdit = !!register?.id;
  const [form, setForm] = useState({
    name: register?.name ?? '', type: register?.type ?? 'ESAP',
    project_id: register?.project_id ?? '', sub_section_id: register?.sub_section_id ?? '',
    reference: register?.reference ?? '', source: register?.source ?? '',
    issued_date: register?.issued_date ?? '', due_date: register?.due_date ?? '',
    description: register?.description ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const subs = projects.find(p => p.id === Number(form.project_id))?.grv_sub_sections || [];

  async function save() {
    if (!form.name.trim())  { setError('Give it a name, e.g. "ESAP 2026 — EBID".'); return; }
    if (!form.project_id)   { setError('Choose a project.'); return; }
    setSaving(true); setError('');
    try {
      if (isEdit) await api.patch(`/esg-checklist/registers/${register.id}`, form);
      else        await api.post('/esg-checklist/registers', form);
      onSaved(); onClose();
    } catch (err) { setError(err.response?.data?.error || 'Could not save.'); }
    setSaving(false);
  }

  return (
    <Modal wide onClose={onClose} title={isEdit ? 'Edit ESAP' : 'New ESAP / RFI'}
      subtitle="The container. You add its items next, then share them out.">
      <div className="px-6 py-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <Field label="Name" required>
              <input type="text" value={form.name} placeholder="ESAP 2026 — EBID"
                onChange={e => { set('name', e.target.value); setError(''); }} className={inputCls} />
            </Field>
          </div>
          <Field label="Type">
            <select value={form.type} onChange={e => set('type', e.target.value)} className={inputCls}>
              {types.map(t => <option key={t.id} value={t.name}>{t.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Project" required>
            <select value={form.project_id} className={inputCls}
              onChange={e => { set('project_id', e.target.value); set('sub_section_id', ''); }}>
              <option value="">Select project...</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Sub-section" hint="Leave empty if it covers the whole project.">
            <select value={form.sub_section_id ?? ''} className={inputCls} disabled={!subs.length}
              onChange={e => set('sub_section_id', e.target.value)}>
              <option value="">Whole project</option>
              {subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Reference" hint="e.g. ESAP-2026-01"><input type="text" value={form.reference ?? ''}
            onChange={e => set('reference', e.target.value)} className={inputCls} placeholder="Optional" /></Field>
          <Field label="Issued by" hint="Lender or consultant"><input type="text" value={form.source ?? ''}
            onChange={e => set('source', e.target.value)} className={inputCls} placeholder="e.g. EBID" /></Field>
          <Field label="Issued on"><input type="date" value={form.issued_date ?? ''}
            onChange={e => set('issued_date', e.target.value)} className={inputCls} /></Field>
          <Field label="Overall deadline"><input type="date" value={form.due_date ?? ''}
            onChange={e => set('due_date', e.target.value)} className={inputCls} /></Field>
        </div>

        <Field label="Notes">
          <textarea rows={2} value={form.description ?? ''} onChange={e => set('description', e.target.value)}
            className={inputCls + ' resize-y'} placeholder="Context, scope, conditions..." />
        </Field>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
          {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Create'}
        </button>
      </div>
    </Modal>
  );
}

// ── Create / edit one item ──────────────────────────────────────────────────
function ItemModal({ item, registerId, projects, people, onClose, onSaved }) {
  const isEdit = !!item?.id;
  const [form, setForm] = useState({
    project_id: item?.project_id ?? '', sub_section_id: item?.sub_section_id ?? '',
    reference: item?.reference ?? '', title: item?.title ?? '', description: item?.description ?? '',
    deadline: item?.deadline ?? '', assigned_to: item?.assigned_to ?? '',
    priority: item?.priority ?? 'medium', status: item?.status ?? 'not_started',
    comments: item?.comments ?? '', register_id: item?.register_id ?? registerId ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const subs = projects.find(p => p.id === Number(form.project_id))?.grv_sub_sections || [];

  async function save() {
    if (!form.title.trim()) { setError('Give the item a title.'); return; }
    if (!form.project_id)   { setError('Choose a project.'); return; }
    setSaving(true); setError('');
    try {
      if (isEdit) await api.patch(`/esg-checklist/items/${item.id}`, form);
      else        await api.post('/esg-checklist/items', form);
      onSaved(); onClose();
    } catch (err) { setError(err.response?.data?.error || 'Could not save.'); }
    setSaving(false);
  }

  return (
    <Modal wide onClose={onClose} title={isEdit ? 'Edit item' : 'Add item'}
      subtitle="One action, with the person responsible and the date it is due.">
      <div className="px-6 py-5 space-y-4">
        <Field label="Item" required>
          <input type="text" value={form.title} placeholder="e.g. Prepare the Biodiversity Management Plan"
            onChange={e => { set('title', e.target.value); setError(''); }} className={inputCls} />
        </Field>
        <Field label="Description">
          <textarea rows={2} value={form.description ?? ''} onChange={e => set('description', e.target.value)}
            className={inputCls + ' resize-y'} placeholder="What exactly is required..." />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Project" required>
            <select value={form.project_id} className={inputCls}
              onChange={e => { set('project_id', e.target.value); set('sub_section_id', ''); }}>
              <option value="">Select project...</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Sub-section">
            <select value={form.sub_section_id ?? ''} className={inputCls} disabled={!subs.length}
              onChange={e => set('sub_section_id', e.target.value)}>
              <option value="">Whole project</option>
              {subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Responsible person" hint="Pick or type any name.">
            <input type="text" list="esg-people" value={form.assigned_to ?? ''} placeholder="Nobody yet"
              onChange={e => set('assigned_to', e.target.value)} className={inputCls} />
            <datalist id="esg-people">{people.map(p => <option key={p.username} value={p.username} />)}</datalist>
          </Field>
          <Field label="Deadline">
            <input type="date" value={form.deadline ?? ''} onChange={e => set('deadline', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Reference" hint="e.g. ESAP-03">
            <input type="text" value={form.reference ?? ''} onChange={e => set('reference', e.target.value)}
              className={inputCls} placeholder="Optional" />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Priority">
            <select value={form.priority} onChange={e => set('priority', e.target.value)} className={inputCls}>
              {Object.entries(PRIORITIES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={e => set('status', e.target.value)} className={inputCls}>
              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Comments">
          <textarea rows={2} value={form.comments ?? ''} onChange={e => set('comments', e.target.value)}
            className={inputCls + ' resize-y'} placeholder="Progress notes, blockers..." />
        </Field>

        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
        <button onClick={save} disabled={saving}
          className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
          {saving ? 'Saving...' : isEdit ? 'Save changes' : 'Add item'}
        </button>
      </div>
    </Modal>
  );
}

// ── Paste a whole ESAP in one go ────────────────────────────────────────────
function BulkAddModal({ register, onClose, onSaved }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

  async function save() {
    if (!lines.length) { setError('Paste at least one line.'); return; }
    setSaving(true); setError('');
    try {
      // "ESAP-01 | Prepare the Waste Management Plan" -> reference + title
      const items = lines.map(l => {
        const parts = l.split('|');
        return parts.length > 1
          ? { reference: parts[0].trim(), title: parts.slice(1).join('|').trim() }
          : { title: l };
      });
      await api.post(`/esg-checklist/registers/${register.id}/items`, { items });
      onSaved(); onClose();
    } catch (err) { setError(err.response?.data?.error || 'Could not add the items.'); }
    setSaving(false);
  }

  return (
    <Modal wide onClose={onClose} title={`Add several items to ${register.name}`}
      subtitle="One item per line. Assign people and deadlines afterwards in the table.">
      <div className="px-6 py-5 space-y-3">
        <Field label="Items" hint='Optionally put a reference before a "|", e.g. ESAP-01 | Prepare the Waste Management Plan'>
          <textarea rows={10} value={text} onChange={e => { setText(e.target.value); setError(''); }}
            className={inputCls + ' resize-y font-mono text-xs'}
            placeholder={'ESAP-01 | Prepare the Waste Management Plan\nESAP-02 | Appoint a community liaison officer\nESAP-03 | Complete the Livelihood Restoration Plan'} />
        </Field>
        <p className="text-xs text-gray-500">{lines.length} item{lines.length !== 1 ? 's' : ''} will be added.</p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
        <button onClick={save} disabled={saving || !lines.length}
          className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
          {saving ? 'Adding...' : `Add ${lines.length} item${lines.length !== 1 ? 's' : ''}`}
        </button>
      </div>
    </Modal>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────
export default function EsgChecklist({ user }) {
  const canEdit = user?.role === 'admin' || user?.role === 'esg_officer';

  const [tab, setTab] = useState('registers');
  const [registers, setRegisters] = useState([]);
  const [projects, setProjects] = useState([]);
  const [types, setTypes] = useState([]);
  const [people, setPeople] = useState([]);
  const [items, setItems] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [openRegister, setOpenRegister] = useState(null);
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [msg, setMsg] = useState(null);

  const [filters, setFilters] = useState({ project_id: '', subIds: [], status: '', assigned_to: '', due: '' });
  const [search, setSearch] = useState('');

  const [registerModal, setRegisterModal] = useState(null);
  const [itemModal, setItemModal] = useState(null);
  const [bulkModal, setBulkModal] = useState(null);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); };

  const loadCore = useCallback(async () => {
    try {
      const [r, p, c, u, w] = await Promise.all([
        api.get('/esg-checklist/registers'),
        api.get('/projects'),
        api.get('/esg-checklist/categories'),
        api.get('/users/assignable').catch(() => ({ data: [] })),
        api.get('/esg-checklist/workload').catch(() => ({ data: [] })),
      ]);
      setRegisters(r.data); setProjects(p.data); setTypes(c.data); setPeople(u.data); setWorkload(w.data);
      setSetupNeeded(false);
    } catch (err) {
      if (err.response?.status === 503) setSetupNeeded(true);
      else flash('error', 'Could not load the check-list.');
    }
  }, []);

  const loadItems = useCallback(async () => {
    const params = new URLSearchParams();
    if (filters.project_id)    params.set('project_id', filters.project_id);
    if (filters.subIds.length) params.set('sub_section_id', filters.subIds.join(','));
    if (filters.status)        params.set('status', filters.status);
    if (filters.assigned_to)   params.set('assigned_to', filters.assigned_to);
    if (filters.due)           params.set('due', filters.due);
    if (search)                params.set('search', search);
    try { setItems((await api.get(`/esg-checklist/items?${params}`)).data); } catch { /* keep screen */ }
  }, [filters, search]);

  useEffect(() => { loadCore().finally(() => setLoading(false)); }, [loadCore]);
  useEffect(() => { loadItems(); }, [loadItems]);

  async function reload() { await loadCore(); await loadItems(); }

  // Inline edits from the tables -- this is how items get shared out.
  async function patchItem(id, patch) {
    try { await api.patch(`/esg-checklist/items/${id}`, patch); await reload(); }
    catch { flash('error', 'Could not save that change.'); }
  }

  async function removeItem(i) {
    if (!window.confirm(`Delete "${i.title}"?`)) return;
    try { await api.delete(`/esg-checklist/items/${i.id}`); flash('success', 'Item deleted.'); reload(); }
    catch { flash('error', 'Could not delete the item.'); }
  }

  async function removeRegister(r) {
    if (!window.confirm(`Delete "${r.name}" and its ${r.total} item(s)? This cannot be undone.`)) return;
    try {
      await api.delete(`/esg-checklist/registers/${r.id}`);
      flash('success', 'Deleted.'); setOpenRegister(null); reload();
    } catch { flash('error', 'Could not delete it.'); }
  }

  const openItems = openRegister ? items.filter(i => i.register_id === openRegister.id) : [];

  const totals = registers.reduce((a, r) => ({
    total: a.total + r.total, complete: a.complete + r.complete, overdue: a.overdue + r.overdue,
  }), { total: 0, complete: 0, overdue: 0 });
  const overallPct = totals.total ? Math.round((totals.complete / totals.total) * 100) : 0;
  const dueSoon = items.filter(i => i.deadline && !i.is_overdue && i.status !== 'complete'
    && i.status !== 'na' && daysUntil(i.deadline) <= 30).length;

  const subOptions = (filters.project_id
    ? (projects.find(p => p.id === Number(filters.project_id))?.grv_sub_sections || [])
    : projects.flatMap(p => p.grv_sub_sections || [])).map(s => ({ value: s.id, label: s.name }));

  const hasFilters = filters.project_id || filters.subIds.length || filters.status
    || filters.assigned_to || filters.due || search;

  function exportCSV() {
    const cols = ['reference', 'title', 'register_name', 'register_type', 'project_name', 'sub_section_name',
      'assigned_to', 'deadline', 'status', 'priority', 'comments'];
    const rows = [cols.join(','), ...items.map(i => cols.map(c => JSON.stringify(i[c] ?? '')).join(','))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `esg-checklist-${today()}.csv`;
    a.click();
  }

  const TABS = [
    { key: 'registers', label: `ESAPs & RFIs (${registers.length})` },
    { key: 'items',     label: `All items (${items.length})` },
    { key: 'people',    label: 'By person' },
    { key: 'dashboard', label: 'Dashboard' },
  ];

  // Shared item table, used inside an ESAP and in the All items tab
  function ItemTable({ rows, showRegister }) {
    return (
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
              {['Ref', 'Item', ...(showRegister ? ['ESAP / RFI'] : []), 'Project', 'Responsible', 'Deadline', 'Status', ''].map((h, n) => (
                <th key={n} className="px-3 py-3 text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-gray-400 text-sm">
                {hasFilters ? 'Nothing matches these filters.' : 'No items yet.'}
              </td></tr>
            )}
            {rows.map(i => (
              <tr key={i.id} className="hover:bg-amber-50/20 align-top">
                <td className="px-3 py-2.5 font-mono text-xs font-bold text-[#1a3c5e] whitespace-nowrap">{i.reference || '—'}</td>
                <td className="px-3 py-2.5">
                  <p className="text-sm font-semibold text-gray-800">{i.title}</p>
                  {i.description && <p className="text-xs text-gray-400 max-w-[320px] truncate">{i.description}</p>}
                </td>
                {showRegister && (
                  <td className="px-3 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                    {i.register_name || <span className="text-gray-300">Unfiled</span>}
                  </td>
                )}
                <td className="px-3 py-2.5 text-xs text-gray-500 whitespace-nowrap">
                  {i.project_name}{i.sub_section_name ? <span className="text-gray-400"> — {i.sub_section_name}</span> : ''}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {canEdit ? (
                    <input type="text" list="esg-people" defaultValue={i.assigned_to || ''} placeholder="Unassigned"
                      onBlur={e => e.target.value !== (i.assigned_to || '') && patchItem(i.id, { assigned_to: e.target.value })}
                      className={cellCls + ' w-32'} />
                  ) : <span className="text-xs text-gray-600">{i.assigned_to || '—'}</span>}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {canEdit ? (
                    <input type="date" defaultValue={i.deadline || ''}
                      onChange={e => patchItem(i.id, { deadline: e.target.value })}
                      className={`${cellCls} ${i.is_overdue ? 'text-red-600 font-bold border-red-300' : ''}`} />
                  ) : (
                    <span className={i.is_overdue ? 'text-red-600 font-bold text-xs' : 'text-xs text-gray-600'}>{fmtDate(i.deadline)}</span>
                  )}
                  {i.is_overdue && <span className="ml-1.5 text-[10px] font-bold text-red-600">LATE</span>}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {canEdit ? (
                    <select value={i.status} onChange={e => patchItem(i.id, { status: e.target.value })}
                      className={`px-2 py-1 rounded-full text-xs font-semibold border-0 cursor-pointer ${STATUS_META[i.status]?.bg} ${STATUS_META[i.status]?.text}`}>
                      {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                    </select>
                  ) : <Badge meta={STATUS_META[i.status]} />}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {canEdit && (
                    <div className="flex gap-1.5">
                      <button onClick={() => setItemModal(i)} className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Edit</button>
                      <button onClick={() => removeItem(i)} className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100">Del</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        <datalist id="esg-people">{people.map(p => <option key={p.username} value={p.username} />)}</datalist>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#1a3c5e] tracking-tight">ESG Check-list</h1>
            <p className="text-sm text-gray-400 mt-0.5">
              ESAPs and ESDD requests — every item with a responsible person and a deadline
            </p>
          </div>
          <div className="flex gap-2">
            <button onClick={exportCSV} className="px-3 py-2 text-xs font-medium text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-50 bg-white">
              Export CSV
            </button>
            {canEdit && (
              <button onClick={() => setRegisterModal({})} className="px-3 py-2 text-xs font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">
                + New ESAP / RFI
              </button>
            )}
          </div>
        </div>

        {msg && (
          <div className={`px-4 py-3 rounded-xl text-sm font-semibold ${msg.type === 'success'
            ? 'bg-green-50 text-green-700 border border-green-200'
            : 'bg-red-50 text-red-700 border border-red-200'}`}>{msg.text}</div>
        )}

        {setupNeeded && (
          <div className="px-5 py-4 rounded-xl bg-amber-50 border border-amber-300">
            <p className="text-sm font-bold text-amber-800">One setup step left</p>
            <p className="text-sm text-amber-700 mt-1">
              Run <code className="font-mono bg-amber-100 px-1 rounded">scripts/create-esg-registers.sql</code> in
              the Supabase SQL Editor, then reload this page.
            </p>
          </div>
        )}

        {!openRegister && (
          <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-amber-100 w-fit shadow-sm">
            {TABS.map(t => (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
                  tab === t.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>
                {t.label}
              </button>
            ))}
          </div>
        )}

        {loading && <div className="text-center py-16 text-gray-400">Loading…</div>}

        {/* ══════ ONE ESAP ══════ */}
        {!loading && openRegister && (
          <div className="space-y-4">
            <button onClick={() => setOpenRegister(null)} className="text-sm font-semibold text-[#1a3c5e] hover:underline">
              ← Back to all ESAPs
            </button>

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 bg-gradient-to-r from-[#1a3c5e] to-[#28527a] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-white/20 text-white rounded text-[11px] font-bold">{openRegister.type}</span>
                    <span className="text-white font-black text-base">{openRegister.name}</span>
                  </div>
                  <p className="text-xs text-blue-100/80 mt-1">
                    {openRegister.project_name}{openRegister.sub_section_name ? ` — ${openRegister.sub_section_name}` : ''}
                    {openRegister.source ? ` · issued by ${openRegister.source}` : ''}
                    {openRegister.issued_date ? ` · ${fmtDate(openRegister.issued_date)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-black text-white">{openRegister.pct}%</span>
                  {canEdit && (
                    <>
                      <button onClick={() => setBulkModal(openRegister)}
                        className="px-3 py-1.5 text-xs font-bold bg-white/15 text-white rounded-lg hover:bg-white/25">Paste items</button>
                      <button onClick={() => setItemModal({ register_id: openRegister.id, project_id: openRegister.project_id, sub_section_id: openRegister.sub_section_id })}
                        className="px-3 py-1.5 text-xs font-bold bg-[#FFD700] text-[#1a3c5e] rounded-lg hover:bg-[#e6c200]">+ Item</button>
                      <button onClick={() => setRegisterModal(openRegister)}
                        className="px-3 py-1.5 text-xs font-bold bg-white/15 text-white rounded-lg hover:bg-white/25">Edit</button>
                      <button onClick={() => removeRegister(openRegister)}
                        className="px-3 py-1.5 text-xs font-bold bg-red-500/80 text-white rounded-lg hover:bg-red-500">Delete</button>
                    </>
                  )}
                </div>
              </div>
              <div className="px-5 py-3 border-b border-gray-100">
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${barColor(openRegister.pct)}`} style={{ width: `${openRegister.pct}%` }} />
                </div>
                <div className="flex gap-4 mt-2 text-xs text-gray-500">
                  <span>{openRegister.complete} complete</span>
                  <span>{openRegister.inProgress} in progress</span>
                  <span>{openRegister.notStarted} not started</span>
                  {openRegister.overdue > 0 && <span className="text-red-600 font-bold">{openRegister.overdue} overdue</span>}
                </div>
              </div>
              <ItemTable rows={openItems} showRegister={false} />
            </div>
          </div>
        )}

        {/* ══════ REGISTERS ══════ */}
        {!loading && !openRegister && tab === 'registers' && (
          <div className="space-y-4">
            {registers.length === 0 && !setupNeeded && (
              <div className="bg-white rounded-2xl border border-amber-100 p-10 text-center">
                <p className="text-gray-500 font-semibold">No ESAPs yet.</p>
                <p className="text-sm text-gray-400 mt-1">
                  {canEdit ? 'Create one with "+ New ESAP / RFI", then paste in its items and share them out.'
                    : 'Nothing has been created yet.'}
                </p>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {registers.map(r => (
                <button key={r.id} onClick={() => setOpenRegister(r)}
                  className="text-left bg-white rounded-2xl border border-amber-100 shadow-sm hover:border-[#1a3c5e]/40 hover:shadow transition-all overflow-hidden">
                  <div className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="px-2 py-0.5 bg-[#1a3c5e] text-white rounded text-[10px] font-bold">{r.type}</span>
                          {r.reference && <span className="font-mono text-[11px] text-gray-400">{r.reference}</span>}
                        </div>
                        <p className="font-black text-[#1a3c5e] truncate">{r.name}</p>
                        <p className="text-xs text-gray-400 truncate">
                          {r.project_name}{r.sub_section_name ? ` — ${r.sub_section_name}` : ''}
                          {r.source ? ` · ${r.source}` : ''}
                        </p>
                      </div>
                      <span className="text-2xl font-black text-[#1a3c5e] flex-shrink-0">{r.pct}%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                      <div className={`h-full rounded-full ${barColor(r.pct)}`} style={{ width: `${r.pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-500">
                        {r.complete}/{r.total} done
                        {r.overdue > 0 && <span className="text-red-600 font-bold ml-2">{r.overdue} overdue</span>}
                        {r.due_date && <span className="text-gray-400 ml-2">due {fmtDate(r.due_date)}</span>}
                      </span>
                      <Assignees names={r.owners} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ══════ ALL ITEMS ══════ */}
        {!loading && !openRegister && tab === 'items' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm px-5 py-3.5 flex flex-wrap gap-2 items-center">
              <select value={filters.project_id} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white min-w-[150px]"
                onChange={e => setFilters(f => ({ ...f, project_id: e.target.value, subIds: [] }))}>
                <option value="">Project — All</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <MultiSelectDropdown label="Sub-sections" options={subOptions} selected={filters.subIds}
                onChange={v => setFilters(f => ({ ...f, subIds: v }))} emptyText="No sub-sections yet." />
              <select value={filters.assigned_to} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, assigned_to: e.target.value }))}>
                <option value="">Responsible — All</option>
                {workload.filter(w => w.name !== '(unassigned)').map(w => <option key={w.name} value={w.name}>{w.name}</option>)}
              </select>
              <select value={filters.status} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
                <option value="">Status — All</option>
                {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </select>
              <select value={filters.due} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setFilters(f => ({ ...f, due: e.target.value }))}>
                <option value="">Deadline — Any</option>
                <option value="overdue">Overdue</option>
                <option value="soon">Due in 30 days</option>
              </select>
              <input type="text" value={search} placeholder="Search items..." onChange={e => setSearch(e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg flex-1 min-w-[160px]" />
              {hasFilters && (
                <button onClick={() => { setFilters({ project_id: '', subIds: [], status: '', assigned_to: '', due: '' }); setSearch(''); }}
                  className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50">Clear filters</button>
              )}
              {canEdit && (
                <button onClick={() => setItemModal({})}
                  className="px-3 py-2 text-xs font-bold bg-[#1a3c5e] text-white rounded-lg hover:bg-[#122d47]">+ Item</button>
              )}
            </div>
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
              <ItemTable rows={items} showRegister />
            </div>
          </div>
        )}

        {/* ══════ BY PERSON ══════ */}
        {!loading && !openRegister && tab === 'people' && (
          <div className="bg-white rounded-2xl border border-amber-100 shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Who is carrying what</p>
            </div>
            {workload.length === 0 ? (
              <p className="px-5 py-10 text-center text-gray-400 text-sm">Nothing assigned yet.</p>
            ) : (
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
                    {['Person', 'Open', 'Overdue', 'Complete', 'Total', ''].map((h, n) => (
                      <th key={n} className="px-5 py-3 text-[11px] font-bold text-gray-400 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {workload.map(w => (
                    <tr key={w.name} className="hover:bg-amber-50/20">
                      <td className="px-5 py-3 font-semibold text-gray-800">
                        {w.name === '(unassigned)' ? <span className="text-gray-400 italic">Unassigned</span> : w.name}
                      </td>
                      <td className="px-5 py-3 font-bold text-[#1a3c5e]">{w.open}</td>
                      <td className={`px-5 py-3 font-bold ${w.overdue ? 'text-red-600' : 'text-gray-300'}`}>{w.overdue}</td>
                      <td className="px-5 py-3 text-green-600 font-semibold">{w.complete}</td>
                      <td className="px-5 py-3 text-gray-500">{w.total}</td>
                      <td className="px-5 py-3">
                        <button onClick={() => { setFilters(f => ({ ...f, assigned_to: w.name === '(unassigned)' ? '' : w.name })); setTab('items'); }}
                          className="px-2.5 py-1 text-xs font-semibold bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">
                          See items
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ══════ DASHBOARD ══════ */}
        {!loading && !openRegister && tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KPICard label="Total items" value={totals.total} sub={`across ${registers.length} ESAP/RFI`} bar="bg-[#1a3c5e]" accent="text-[#1a3c5e]" />
              <KPICard label="Complete" value={`${overallPct}%`} sub={`${totals.complete} of ${totals.total} done`} bar="bg-green-500" accent="text-green-600" />
              <KPICard label="Overdue" value={totals.overdue} sub="past their deadline" bar="bg-red-500" accent="text-red-600" />
              <KPICard label="Due in 30 days" value={dueSoon} sub="coming up" bar="bg-amber-400" accent="text-amber-600" />
            </div>

            {projects.map(p => {
              const regs = registers.filter(r => r.project_id === p.id);
              if (!regs.length) return null;
              const t = regs.reduce((a, r) => ({ total: a.total + r.total, complete: a.complete + r.complete, overdue: a.overdue + r.overdue }),
                { total: 0, complete: 0, overdue: 0 });
              const pct = t.total ? Math.round((t.complete / t.total) * 100) : 0;
              return (
                <div key={p.id} className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-[#1a3c5e]">{p.name}</span>
                    <span className="text-sm text-gray-400">
                      {t.complete}/{t.total} · {pct}%
                      {t.overdue > 0 && <span className="text-red-600 font-bold ml-2">{t.overdue} overdue</span>}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden mb-3">
                    <div className={`h-full rounded-full ${barColor(pct)}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {regs.map(r => (
                      <button key={r.id} onClick={() => setOpenRegister(r)}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold text-slate-700">
                        {r.name} <span className="text-slate-400">{r.pct}%</span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {registerModal && (
        <RegisterModal register={registerModal.id ? registerModal : null} projects={projects} types={types}
          onClose={() => setRegisterModal(null)}
          onSaved={async () => { await reload(); if (openRegister) setOpenRegister(null); }} />
      )}
      {itemModal && (
        <ItemModal item={itemModal.id ? itemModal : null} registerId={itemModal.register_id}
          projects={projects} people={people}
          onClose={() => setItemModal(null)} onSaved={reload} />
      )}
      {bulkModal && (
        <BulkAddModal register={bulkModal} onClose={() => setBulkModal(null)} onSaved={reload} />
      )}
    </div>
  );
}
