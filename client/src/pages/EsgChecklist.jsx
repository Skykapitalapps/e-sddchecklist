import { useState, useEffect, useCallback, Fragment } from 'react';
import api from '../api';
import MultiSelectDropdown from '../components/MultiSelectDropdown';

// Wording follows the Pre-FC ESAP Tracker's own status column.
const STATUS_META = {
  not_started: { label: 'Not Started',        bg: 'bg-gray-100',  text: 'text-gray-600'  },
  in_progress: { label: 'In Progress',        bg: 'bg-amber-100', text: 'text-amber-700' },
  submitted:   { label: 'Evidence Submitted', bg: 'bg-blue-100',  text: 'text-blue-700'  },
  complete:    { label: 'Complete / Closed',  bg: 'bg-green-100', text: 'text-green-700' },
  na:          { label: 'N/A',                bg: 'bg-slate-100', text: 'text-slate-400' },
};
const STATUS_ORDER = ['not_started', 'in_progress', 'submitted', 'complete', 'na'];
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };

// Each kind of document gets its own colour so the list reads at a glance.
const TYPE_STYLE = {
  ESAP:       { chip: 'bg-indigo-600 text-white',  accent: 'bg-indigo-500'  },
  'ESDD RFI': { chip: 'bg-amber-500 text-white',   accent: 'bg-amber-400'   },
  SMR:        { chip: 'bg-teal-600 text-white',    accent: 'bg-teal-500'    },
};
const typeStyle = t => TYPE_STYLE[t] || { chip: 'bg-slate-600 text-white', accent: 'bg-slate-400' };

const IFC_PS = ['PS1', 'PS2', 'PS3', 'PS4', 'PS5', 'PS6', 'PS7', 'PS8'];
// "FC Status" column on the ESAP tracker
const FC_STATUSES = ['Pre-FC', 'New Pre-FC', 'Retained (Post-FC)', 'Post-FC'];
const PHASES = ['Pre-FC', 'Post-FC', 'Construction Phase', 'Operations Phase'];

const inputCls = 'w-full px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';
const cellCls  = 'px-2 py-1.5 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-1 focus:ring-[#1a3c5e]';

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
function RegisterModal({ register, projects, types, parties, onClose, onSaved }) {
  const isEdit = !!register?.id;
  const [form, setForm] = useState({
    name: register?.name ?? '', type: register?.type ?? 'ESAP',
    project_id: register?.project_id ?? '', sub_section_id: register?.sub_section_id ?? '',
    reference: register?.reference ?? '', source: register?.source ?? '',
    issued_date: register?.issued_date ?? '', due_date: register?.due_date ?? '',
    description: register?.description ?? '',
    report_number: register?.report_number ?? '', revision: register?.revision ?? '',
    phase: register?.phase ?? '', period_start: register?.period_start ?? '',
    period_end: register?.period_end ?? '', lenders: register?.lenders ?? [],
    iesc: register?.iesc ?? '', borrower: register?.borrower ?? '',
    contractor: register?.contractor ?? '', standards: register?.standards ?? '',
    fc_target_date: register?.fc_target_date ?? '', as_of_date: register?.as_of_date ?? '',
    prepared_by: register?.prepared_by ?? '', reviewed_by: register?.reviewed_by ?? '',
    approved_by: register?.approved_by ?? '',
  });
  const lenderList = parties.filter(p => p.kind === 'lender');
  const iescList   = parties.filter(p => p.kind === 'iesc');
  const isSMR = /SMR/i.test(form.type);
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Reference" hint="e.g. ESAP-2026-01"><input type="text" value={form.reference ?? ''}
            onChange={e => set('reference', e.target.value)} className={inputCls} placeholder="Optional" /></Field>
          <Field label="Report number" hint="e.g. SMR-04"><input type="text" value={form.report_number ?? ''}
            onChange={e => set('report_number', e.target.value)} className={inputCls} placeholder="Optional" /></Field>
          <Field label="Revision" hint="e.g. V0, Rev1"><input type="text" value={form.revision ?? ''}
            onChange={e => set('revision', e.target.value)} className={inputCls} placeholder="Optional" /></Field>
        </div>

        {/* Who it involves — the part that changes with every document */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
          <p className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Who it involves</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Lenders" hint="A document usually covers several.">
              <MultiSelectDropdown label="Lenders" width="w-full"
                options={lenderList.map(l => ({ value: l.name, label: l.name }))}
                selected={form.lenders} onChange={v => set('lenders', v)}
                emptyText="Add lenders under Manage." />
            </Field>
            <Field label="IESC" hint="Independent E&S consultant.">
              <input type="text" list="esg-iesc-list" value={form.iesc ?? ''}
                onChange={e => set('iesc', e.target.value)} className={inputCls} placeholder="e.g. Earth Active" />
              <datalist id="esg-iesc-list">{iescList.map(i => <option key={i.id} value={i.name} />)}</datalist>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Issued by" hint="Who sent it"><input type="text" value={form.source ?? ''}
              onChange={e => set('source', e.target.value)} className={inputCls} placeholder="e.g. EBID" /></Field>
            <Field label="Borrower"><input type="text" value={form.borrower ?? ''}
              onChange={e => set('borrower', e.target.value)} className={inputCls} placeholder="e.g. FMW" /></Field>
            <Field label="Contractor"><input type="text" value={form.contractor ?? ''}
              onChange={e => set('contractor', e.target.value)} className={inputCls} placeholder="e.g. Hitech" /></Field>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Phase">
            <select value={form.phase ?? ''} onChange={e => set('phase', e.target.value)} className={inputCls}>
              <option value="">— None —</option>
              {PHASES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Issued on"><input type="date" value={form.issued_date ?? ''}
            onChange={e => set('issued_date', e.target.value)} className={inputCls} /></Field>
          <Field label="Overall deadline"><input type="date" value={form.due_date ?? ''}
            onChange={e => set('due_date', e.target.value)} className={inputCls} /></Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Field label={isSMR ? 'Period from' : 'Period from (optional)'}>
            <input type="date" value={form.period_start ?? ''} onChange={e => set('period_start', e.target.value)} className={inputCls} />
          </Field>
          <Field label="Period to">
            <input type="date" value={form.period_end ?? ''} onChange={e => set('period_end', e.target.value)} className={inputCls} />
          </Field>
          <Field label="FC target date"><input type="date" value={form.fc_target_date ?? ''}
            onChange={e => set('fc_target_date', e.target.value)} className={inputCls} /></Field>
          <Field label="Tracker as of"><input type="date" value={form.as_of_date ?? ''}
            onChange={e => set('as_of_date', e.target.value)} className={inputCls} /></Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Prepared by"><input type="text" value={form.prepared_by ?? ''}
            onChange={e => set('prepared_by', e.target.value)} className={inputCls} /></Field>
          <Field label="Reviewed by"><input type="text" value={form.reviewed_by ?? ''}
            onChange={e => set('reviewed_by', e.target.value)} className={inputCls} /></Field>
          <Field label="Approved by"><input type="text" value={form.approved_by ?? ''}
            onChange={e => set('approved_by', e.target.value)} className={inputCls} /></Field>
        </div>

        <Field label="Applicable standards" hint="e.g. IFC PS (2012), Equator Principles IV, World Bank EHS, FMEnv EIA Act">
          <input type="text" value={form.standards ?? ''} onChange={e => set('standards', e.target.value)} className={inputCls} />
        </Field>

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
function ItemModal({ item, registerId, registerType, projects, people, onClose, onSaved }) {
  const isEdit = !!item?.id;
  const [form, setForm] = useState({
    project_id: item?.project_id ?? '', sub_section_id: item?.sub_section_id ?? '',
    reference: item?.reference ?? '', title: item?.title ?? '', description: item?.description ?? '',
    deadline: item?.deadline ?? '', assigned_to: item?.assigned_to ?? '',
    priority: item?.priority ?? 'medium', status: item?.status ?? 'not_started',
    comments: item?.comments ?? '', register_id: item?.register_id ?? registerId ?? '',
    ifc_ps: item?.ifc_ps ?? '', topic: item?.topic ?? '', finding: item?.finding ?? '',
    fc_status: item?.fc_status ?? '', due_date_text: item?.due_date_text ?? '',
    evidence_reference: item?.evidence_reference ?? '', evidence_sent_date: item?.evidence_sent_date ?? '',
    lender_comment_ref: item?.lender_comment_ref ?? '',
    date_requested: item?.date_requested ?? '', date_received: item?.date_received ?? '',
    reviewer: item?.reviewer ?? '', document_location: item?.document_location ?? '',
  });
  // An RFI item is a document being requested; an ESAP item is an action.
  const type = registerType || item?.register_type || '';
  const isRFI = /RFI/i.test(type);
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
        <Field label={isRFI ? 'Document requested' : 'Action required'} required>
          <input type="text" value={form.title}
            placeholder={isRFI ? 'e.g. Grievance Register: Community / PAP log' : 'e.g. Prepare the Biodiversity Management Plan'}
            onChange={e => { set('title', e.target.value); setError(''); }} className={inputCls} />
        </Field>
        <Field label={isRFI ? 'Reason for request / comments' : 'Description'}>
          <textarea rows={2} value={form.description ?? ''} onChange={e => set('description', e.target.value)}
            className={inputCls + ' resize-y'} placeholder="What exactly is required..." />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="IFC PS">
            <select value={form.ifc_ps ?? ''} onChange={e => set('ifc_ps', e.target.value)} className={inputCls}>
              <option value="">— None —</option>
              {IFC_PS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Topic" hint="e.g. Grievance Mechanism, Water Supply">
              <input type="text" value={form.topic ?? ''} onChange={e => set('topic', e.target.value)} className={inputCls} />
            </Field>
          </div>
        </div>

        {!isRFI && (
          <Field label="Finding / potential risk" hint="Why the lender raised it.">
            <textarea rows={2} value={form.finding ?? ''} onChange={e => set('finding', e.target.value)}
              className={inputCls + ' resize-y'} />
          </Field>
        )}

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

        {/* Evidence — what proves it is done, and when the lenders got it */}
        <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-3">
          <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">
            {isRFI ? 'Request tracking' : 'Evidence'}
          </p>
          {isRFI ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Date requested"><input type="date" value={form.date_requested ?? ''}
                  onChange={e => set('date_requested', e.target.value)} className={inputCls} /></Field>
                <Field label="Date received"><input type="date" value={form.date_received ?? ''}
                  onChange={e => set('date_received', e.target.value)} className={inputCls} /></Field>
                <Field label="Lead ESDD reviewer"><input type="text" value={form.reviewer ?? ''}
                  onChange={e => set('reviewer', e.target.value)} className={inputCls} placeholder="Their reviewer" /></Field>
              </div>
              <Field label="Document name / where it lives" hint="e.g. 1-PS1\6. Stakeholder Engagement\...">
                <input type="text" value={form.document_location ?? ''}
                  onChange={e => set('document_location', e.target.value)} className={inputCls} />
              </Field>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="FC status">
                  <select value={form.fc_status ?? ''} onChange={e => set('fc_status', e.target.value)} className={inputCls}>
                    <option value="">— None —</option>
                    {FC_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </Field>
                <Field label="Evidence sent to lenders"><input type="date" value={form.evidence_sent_date ?? ''}
                  onChange={e => set('evidence_sent_date', e.target.value)} className={inputCls} /></Field>
                <Field label="Lender comment ref" hint="e.g. G-5, G-22">
                  <input type="text" value={form.lender_comment_ref ?? ''}
                    onChange={e => set('lender_comment_ref', e.target.value)} className={inputCls} />
                </Field>
              </div>
              <Field label="Evidence / documentation reference">
                <textarea rows={2} value={form.evidence_reference ?? ''}
                  onChange={e => set('evidence_reference', e.target.value)} className={inputCls + ' resize-y'} />
              </Field>
              <Field label="Due date as written in the ESAP" hint='Kept word for word, e.g. "12-Oct-2026 to 7-Dec-2026 (POST-FC)"'>
                <input type="text" value={form.due_date_text ?? ''}
                  onChange={e => set('due_date_text', e.target.value)} className={inputCls} />
              </Field>
            </>
          )}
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

// ── Reissue an ESAP as a new revision ───────────────────────────────────────
// The point of this screen is the middle step: before anything is written you
// see, item by item, what the new issue adds, rewords, keeps and drops — and
// you can correct a wrong match, which is what renumbering breaks.

// Titles are compared loosely: a reissue rarely preserves punctuation or case.
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function RevisionModal({ register, onClose, onSaved }) {
  const [step, setStep] = useState('paste');
  const [text, setText] = useState('');
  const [meta, setMeta] = useState({
    revision: '', issued_date: '', source: register.source || '', archive_previous: true,
  });
  const [oldItems, setOldItems] = useState([]);
  const [plan, setPlan] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Every item of the document, not just the ones passing the page filters
  useEffect(() => {
    api.get(`/esg-checklist/items?register_id=${register.id}`)
      .then(r => setOldItems(r.data))
      .catch(() => setError('Could not read the current items.'));
  }, [register.id]);

  function reconcile() {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) { setError('Paste the new list first.'); return; }

    const byRef   = new Map(oldItems.filter(i => i.reference).map(i => [norm(i.reference), i]));
    const byTitle = new Map(oldItems.map(i => [norm(i.title), i]));
    const taken   = new Set();

    const rows = lines.map(line => {
      const parts = line.split('|');
      const reference = parts.length > 1 ? parts[0].trim() : '';
      const title     = parts.length > 1 ? parts.slice(1).join('|').trim() : line;

      // Reference first — it is what the lender renumbers against — then the
      // wording, so a retitled item still finds its predecessor.
      let from = reference ? byRef.get(norm(reference)) : null;
      if (from && taken.has(from.id)) from = null;
      if (!from) {
        const byWords = byTitle.get(norm(title));
        if (byWords && !taken.has(byWords.id)) from = byWords;
      }
      if (from) taken.add(from.id);

      return {
        reference, title,
        carried_from_id: from?.id || null,
        action: !from ? 'new' : norm(from.title) === norm(title) ? 'carried' : 'changed',
      };
    });

    setPlan(rows);
    setError('');
    setStep('review');
  }

  // Re-link a row by hand: the one case the matcher cannot get right on its own
  function relink(idx, oldId) {
    setPlan(p => p.map((row, i) => {
      if (i !== idx) return row;
      const from = oldItems.find(o => String(o.id) === String(oldId));
      return {
        ...row,
        carried_from_id: from?.id || null,
        action: !from ? 'new' : norm(from.title) === norm(row.title) ? 'carried' : 'changed',
      };
    }));
  }

  const kept    = new Set(plan.map(r => r.carried_from_id).filter(Boolean));
  const removed = oldItems.filter(o => !kept.has(o.id));
  const count   = a => plan.filter(r => r.action === a).length;

  async function save() {
    setBusy(true); setError('');
    try {
      const { data } = await api.post(`/esg-checklist/registers/${register.id}/revision`, {
        ...meta, items: plan,
      });
      onSaved(data); onClose();
    } catch (e) {
      const d = e.response?.data;
      // A missing migration is the one failure worth spelling out
      setError(d?.error === 'setup_required' ? d.message : d?.error || 'Could not create the revision.');
    }
    setBusy(false);
  }

  const TAG = {
    new:     ['New',     'bg-emerald-100 text-emerald-800'],
    changed: ['Reworded', 'bg-amber-100 text-amber-800'],
    carried: ['Unchanged', 'bg-gray-100 text-gray-600'],
  };

  return (
    <Modal wide onClose={onClose}
      title={`New revision of ${register.name}`}
      subtitle={step === 'paste'
        ? 'Paste the list exactly as the new issue has it. Nothing is written until you confirm.'
        : 'Check what the new issue does to each item, then confirm.'}>
      {step === 'paste' ? (
        <>
          <div className="px-6 py-5 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <Field label="Revision" hint="e.g. Rev2">
                <input type="text" value={meta.revision} className={inputCls} placeholder="Rev2"
                  onChange={e => setMeta(m => ({ ...m, revision: e.target.value }))} />
              </Field>
              <Field label="Issued on">
                <input type="date" value={meta.issued_date} className={inputCls}
                  onChange={e => setMeta(m => ({ ...m, issued_date: e.target.value }))} />
              </Field>
              <Field label="Issued by" hint="IESC or lender">
                <input type="text" value={meta.source} className={inputCls}
                  onChange={e => setMeta(m => ({ ...m, source: e.target.value }))} />
              </Field>
            </div>
            <Field label="Items in the new issue"
              hint='One per line. Keep the reference before a "|" so renumbering can be traced.'>
              <textarea rows={11} value={text} onChange={e => { setText(e.target.value); setError(''); }}
                className={inputCls + ' resize-y font-mono text-xs'}
                placeholder={'ESAP-01 | Prepare the Waste Management Plan\nESAP-02 | Appoint a community liaison officer'} />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              {/* Most reissues change a handful of lines, so editing the current
                  list in place beats retyping it. */}
              <button type="button" disabled={!oldItems.length}
                onClick={() => { setText(oldItems.map(i => [i.reference, i.title].filter(Boolean).join(' | ')).join('\n')); setError(''); }}
                className="px-3 py-1.5 text-xs font-bold text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-blue-50 disabled:opacity-40">
                Start from the current list ({oldItems.length})
              </button>
              <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
                <input type="checkbox" checked={!meta.archive_previous} className="accent-[#1a3c5e]"
                  onChange={e => setMeta(m => ({ ...m, archive_previous: !e.target.checked }))} />
                Keep {register.revision || 'the current version'} editable too
              </label>
            </div>
            <p className="text-xs text-gray-500">
              {register.name} currently has <span className="font-semibold">{oldItems.length}</span> item
              {oldItems.length !== 1 ? 's' : ''}. Their progress will be brought forward wherever the item survives.
            </p>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </div>
          <div className="px-6 pb-5 flex gap-3 justify-end">
            <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Cancel</button>
            <button onClick={reconcile} disabled={!text.trim()}
              className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
              Compare with the current issue
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="px-6 py-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[['Added', count('new'), 'text-emerald-700'],
                ['Reworded', count('changed'), 'text-amber-700'],
                ['Unchanged', count('carried'), 'text-gray-600'],
                ['Dropped', removed.length, 'text-red-600']].map(([label, n, cls]) => (
                <div key={label} className="rounded-xl border border-gray-200 px-3 py-2.5 min-w-0">
                  <p className={`text-2xl font-black ${cls}`}>{n}</p>
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wide truncate">{label}</p>
                </div>
              ))}
            </div>

            <div className="border border-gray-200 rounded-xl overflow-hidden max-h-[38vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 sticky top-0">
                  <tr className="text-left text-gray-500">
                    <th className="px-3 py-2 font-bold w-20">Ref</th>
                    <th className="px-3 py-2 font-bold">Item in the new issue</th>
                    <th className="px-3 py-2 font-bold w-24">Change</th>
                    <th className="px-3 py-2 font-bold w-64">Continues</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {plan.map((r, i) => (
                    <tr key={i} className="align-top">
                      <td className="px-3 py-2 font-mono text-gray-500">{r.reference || '—'}</td>
                      <td className="px-3 py-2 text-gray-800">{r.title}</td>
                      <td className="px-3 py-2">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${TAG[r.action][1]}`}>{TAG[r.action][0]}</span>
                      </td>
                      <td className="px-3 py-2">
                        <select value={r.carried_from_id || ''} onChange={e => relink(i, e.target.value)}
                          className="w-full px-2 py-1 text-[11px] border border-gray-200 rounded-md bg-white">
                          <option value="">— nothing, this is new —</option>
                          {oldItems.map(o => (
                            <option key={o.id} value={o.id}>
                              {[o.reference, o.title].filter(Boolean).join(' — ').slice(0, 70)}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {removed.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 px-4 py-3">
                <p className="text-xs font-bold text-red-700 mb-1">
                  {removed.length} item{removed.length !== 1 ? 's' : ''} in {register.revision || 'the current issue'} not
                  carried into this one
                </p>
                <p className="text-[11px] text-red-600/90 leading-relaxed">
                  {removed.slice(0, 6).map(o => [o.reference, o.title].filter(Boolean).join(' — ')).join(' · ')}
                  {removed.length > 6 ? ` · +${removed.length - 6} more` : ''}
                </p>
                <p className="text-[11px] text-gray-500 mt-1.5">
                  They stay visible in the superseded issue. If one should continue, pick it in the “Continues” column above.
                </p>
              </div>
            )}

            <p className="text-xs text-gray-500">
              Confirming creates {meta.revision || 'the new revision'} with these {plan.length} items
              {meta.archive_previous
                ? <> and locks {register.revision || 'the current version'} as read-only — you can unlock it again at any time.</>
                : <> and leaves {register.revision || 'the current version'} editable.</>}
            </p>
            {error && <p className="text-xs text-red-600">{error}</p>}
          </div>
          <div className="px-6 pb-5 flex gap-3 justify-end">
            <button onClick={() => setStep('paste')} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Back</button>
            <button onClick={save} disabled={busy}
              className="px-4 py-2 text-sm font-bold bg-[#1a3c5e] text-white rounded-xl hover:bg-[#122d47] disabled:opacity-50">
              {busy ? 'Creating…' : `Create ${meta.revision || 'the revision'}`}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

// ── What changed between issues ─────────────────────────────────────────────
function HistoryModal({ register, onClose, onOpen }) {
  const [chain, setChain] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get(`/esg-checklist/registers/${register.id}/revisions`)
      .then(r => setChain(r.data))
      .catch(e => setError(e.response?.data?.error === 'setup_required'
        ? e.response.data.message
        : 'Could not read the revision history.'));
  }, [register.id]);

  const names = list => list.map(i => [i.reference, i.title].filter(Boolean).join(' — ')).join(' · ');

  return (
    <Modal wide onClose={onClose} title={`Revision history — ${register.name}`}
      subtitle="Every issue of this document, oldest first, and what each one changed.">
      <div className="px-6 py-5 space-y-3">
        {error && <p className="text-xs text-red-600">{error}</p>}
        {!chain && !error && <p className="text-sm text-gray-400">Loading…</p>}
        {chain?.length === 1 && (
          <p className="text-xs text-gray-500">
            This is the first issue — nothing has superseded it yet.
          </p>
        )}
        {chain?.map((r, idx) => (
          <div key={r.id} className={`rounded-xl border px-4 py-3 ${r.id === register.id ? 'border-[#1a3c5e]/40 bg-[#1a3c5e]/5' : 'border-gray-200'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-[#1a3c5e]">{r.revision || `Issue ${idx + 1}`}</span>
                {r.archived
                  ? <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-gray-200 text-gray-600">Superseded</span>
                  : <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">Current</span>}
                <span className="text-xs text-gray-500">{r.issued_date ? fmtDate(r.issued_date) : 'no issue date'}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-500">{r.complete}/{r.total} · {r.pct}%</span>
                {r.id !== register.id && (
                  <button onClick={() => { onOpen(r.id); onClose(); }}
                    className="text-xs font-bold text-[#1a3c5e] hover:underline">Open</button>
                )}
              </div>
            </div>
            {idx > 0 && (
              <div className="mt-2 space-y-1 text-[11px] leading-relaxed">
                <p><span className="font-bold text-emerald-700">{r.added.length} added</span>
                  {r.added.length > 0 && <span className="text-gray-500"> — {names(r.added.slice(0, 4))}{r.added.length > 4 ? ` · +${r.added.length - 4}` : ''}</span>}</p>
                <p><span className="font-bold text-amber-700">{r.changed.length} reworded</span>
                  {r.changed.length > 0 && <span className="text-gray-500"> — {names(r.changed.slice(0, 4))}{r.changed.length > 4 ? ` · +${r.changed.length - 4}` : ''}</span>}</p>
                <p><span className="font-bold text-red-600">{r.removed.length} dropped</span>
                  {r.removed.length > 0 && <span className="text-gray-500"> — {names(r.removed.slice(0, 4))}{r.removed.length > 4 ? ` · +${r.removed.length - 4}` : ''}</span>}</p>
                <p className="text-gray-400">{r.carried} carried over unchanged</p>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="px-6 pb-5 flex justify-end">
        <button onClick={onClose} className="px-4 py-2 text-sm font-semibold text-gray-600 border border-gray-200 rounded-xl hover:bg-gray-50">Close</button>
      </div>
    </Modal>
  );
}

// ── Main page ───────────────────────────────────────────────────────────────
export default function EsgChecklist({ user }) {
  const isAdmin = user?.role === 'admin';
  const canEdit = isAdmin || user?.role === 'esg_officer';

  const [tab, setTab] = useState('registers');
  const [registers, setRegisters] = useState([]);
  const [projects, setProjects] = useState([]);
  const [types, setTypes] = useState([]);
  const [people, setPeople] = useState([]);
  const [parties, setParties] = useState([]);
  const [items, setItems] = useState([]);
  const [workload, setWorkload] = useState([]);
  const [openRegister, setOpenRegister] = useState(null);
  const [loading, setLoading] = useState(true);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [msg, setMsg] = useState(null);

  const [filters, setFilters] = useState({ project_id: '', subIds: [], status: '', assigned_to: '', due: '' });
  const [search, setSearch] = useState('');

  const [docFilters, setDocFilters] = useState({ project_id: '', subIds: [], type: '' });
  const [activePart, setActivePart] = useState(null);
  const [docSearch, setDocSearch] = useState('');
  const [docStatus, setDocStatus] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [bulk, setBulk] = useState({ assigned_to: '', deadline: '', status: '' });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [newParty, setNewParty] = useState({ lender: '', iesc: '', type: '' });
  const [registerModal, setRegisterModal] = useState(null);
  const [itemModal, setItemModal] = useState(null);
  const [bulkModal, setBulkModal] = useState(null);
  const [revisionModal, setRevisionModal] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);

  const flash = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg(null), 4000); };

  const loadCore = useCallback(async () => {
    try {
      const [r, p, c, u, w, pa] = await Promise.all([
        api.get('/esg-checklist/registers'),
        api.get('/projects'),
        api.get('/esg-checklist/categories'),
        api.get('/users/assignable').catch(() => ({ data: [] })),
        api.get('/esg-checklist/workload').catch(() => ({ data: [] })),
        api.get('/esg-checklist/parties').catch(() => ({ data: [] })),
      ]);
      setRegisters(r.data); setProjects(p.data); setTypes(c.data);
      setPeople(u.data); setWorkload(w.data); setParties(pa.data);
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

  // The open document holds its own progress figures, so refresh it whenever
  // the list reloads -- otherwise the header keeps showing stale percentages.
  useEffect(() => {
    if (!openRegister) return;
    const fresh = registers.find(r => r.id === openRegister.id);
    if (fresh && fresh !== openRegister) setOpenRegister(fresh);
  }, [registers, openRegister]);

  async function reload() { await loadCore(); await loadItems(); }

  const toggleSel = id => setSelected(s => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });
  const clearSel = () => { setSelected(new Set()); setBulk({ assigned_to: '', deadline: '', status: '' }); };

  // Set an owner, a date or a status across everything ticked, in one call
  async function applyBulk() {
    const body = { ids: [...selected] };
    if (bulk.assigned_to) body.assigned_to = bulk.assigned_to;
    if (bulk.deadline)    body.deadline    = bulk.deadline;
    if (bulk.status)      body.status      = bulk.status;
    if (Object.keys(body).length === 1) { flash('error', 'Choose a person, a date or a status to set.'); return; }
    setBulkBusy(true);
    try {
      const r = await api.patch('/esg-checklist/items', body);
      flash('success', `${r.data.updated} item${r.data.updated !== 1 ? 's' : ''} updated.`);
      clearSel();
      await reload();
    } catch (e) { flash('error', e.response?.data?.error || 'Could not apply that.'); }
    setBulkBusy(false);
  }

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
  // A document can arrive as several sheets (the RFI has a master list and a
  // post-site-visit list); each becomes a tab inside the one document.
  const parts = [...new Set(openItems.map(i => i.part).filter(Boolean))];
  const partItems = parts.length > 1 && activePart
    ? openItems.filter(i => i.part === activePart)
    : openItems;
  // A 151-row request list needs narrowing down inside the document itself
  const shownItems = partItems.filter(i => {
    if (docSearch) {
      const s = docSearch.toLowerCase();
      const hay = [i.title, i.reference, i.description, i.topic, i.assigned_to,
        i.document_location, i.evidence_reference].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(s)) return false;
    }
    if (docStatus === 'open')   return i.status !== 'complete' && i.status !== 'na';
    if (docStatus === 'late')   return i.is_overdue;
    if (docStatus && docStatus !== 'open' && docStatus !== 'late') return i.status === docStatus;
    return true;
  });
  const pctOf = list => {
    const counted = list.filter(i => i.status !== 'na');
    return counted.length ? Math.round(counted.filter(i => i.status === 'complete').length / counted.length * 100) : 0;
  };

  // Every issue of the same document, oldest first. Rev1, Rev2 and Rev3 are
  // one document with a history, not three documents, so the list shows the
  // family once and the issues become tabs inside it.
  const chainOf = r => {
    if (!r) return [];
    const byId = new Map(registers.map(x => [x.id, x]));
    let root = byId.get(r.id) || r;
    const seen = new Set();
    while (root.supersedes_id && byId.has(root.supersedes_id) && !seen.has(root.id)) {
      seen.add(root.id);
      root = byId.get(root.supersedes_id);
    }
    const chain = [root];
    for (;;) {
      const next = registers.find(x => x.supersedes_id === chain[chain.length - 1].id);
      if (!next || chain.includes(next)) break;
      chain.push(next);
    }
    return chain;
  };
  // The head of a chain stands for the whole document in the list
  const isHead = r => !registers.some(x => x.supersedes_id === r.id);

  // Documents filtered by project / section / type
  const visibleRegisters = registers.filter(r =>
    isHead(r) &&
    (!docFilters.project_id || r.project_id === Number(docFilters.project_id)) &&
    (!docFilters.subIds.length || docFilters.subIds.map(String).includes(String(r.sub_section_id))) &&
    (!docFilters.type || r.type === docFilters.type));
  // "Rev2 replaced this one" — read off the chain the registers already carry
  const supersededBy = r => registers.find(x => x.supersedes_id === r.id);
  const frozenRegisters = new Set(registers.filter(r => r.archived).map(r => r.id));
  const openChain = chainOf(openRegister);

  function openVersion(v) {
    setOpenRegister(registers.find(r => r.id === v.id) || v);
    setActivePart(null); setDocSearch(''); setDocStatus(''); clearSel();
  }

  // Lock or unlock an older issue, so a correction after the fact stays possible
  async function toggleLock(r) {
    try {
      await api.patch(`/esg-checklist/registers/${r.id}/lock`, { archived: !r.archived });
      flash('success', r.archived ? 'Unlocked — you can edit this version again.' : 'Locked as read-only.');
      await reload();
    } catch (e) {
      const d = e.response?.data;
      flash('error', d?.error === 'setup_required' ? d.message : d?.error || 'Could not change the lock.');
    }
  }
  const docSubGroups = projects
    .filter(p => !docFilters.project_id || p.id === Number(docFilters.project_id))
    .map(p => ({ label: p.name, options: (p.grv_sub_sections || []).map(s => ({ value: s.id, label: s.name })) }));
  const docFiltersOn = docFilters.project_id || docFilters.subIds.length || docFilters.type;

  const totals = registers.reduce((a, r) => ({
    total: a.total + r.total, complete: a.complete + r.complete, overdue: a.overdue + r.overdue,
  }), { total: 0, complete: 0, overdue: 0 });
  const overallPct = totals.total ? Math.round((totals.complete / totals.total) * 100) : 0;
  const dueSoon = items.filter(i => i.deadline && !i.is_overdue && i.status !== 'complete'
    && i.status !== 'na' && daysUntil(i.deadline) <= 30).length;

  // Sub-sections are listed under their project, so the Kebbi ones sit
  // together under Sokoto Badagry rather than loose among LCCH's sections.
  const subGroups = projects
    .filter(p => !filters.project_id || p.id === Number(filters.project_id))
    .map(p => ({ label: p.name, options: (p.grv_sub_sections || []).map(s => ({ value: s.id, label: s.name })) }));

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
    { key: 'registers', label: `Documents (${registers.length})` },
    { key: 'items',     label: `All items (${items.length})` },
    { key: 'people',    label: 'By person' },
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'manage',    label: 'Manage' },
  ];

  async function addParty(kind, name) {
    if (!name.trim()) return;
    try { await api.post('/esg-checklist/parties', { kind, name: name.trim() }); reload(); }
    catch (e) { flash('error', e.response?.data?.error || 'Could not add it.'); }
  }
  async function removeParty(p) {
    if (!window.confirm(`Remove "${p.name}"?`)) return;
    try { await api.delete(`/esg-checklist/parties/${p.id}`); reload(); }
    catch { flash('error', 'Could not remove it.'); }
  }
  async function addType(name) {
    if (!name.trim()) return;
    try { await api.post('/esg-checklist/categories', { name: name.trim() }); reload(); }
    catch (e) { flash('error', e.response?.data?.error || 'Could not add it.'); }
  }

  // Shared item table, used inside an ESAP and in the All items tab
  function ItemTable({ rows, showRegister, grouped, docType, ownSubSection }) {
    const isRFI = /RFI/i.test(docType || '');
    // Keep the document's own structure: items sit under their numbered
    // category heading, in reference order, exactly as the report lists them.
    // An RFI has no headings, so its IFC Performance Standard does the job.
    const groups = [];
    if (grouped) {
      const byCat = new Map();
      for (const i of rows) {
        // An RFI has no section headings, so its Performance Standard groups it
        const key = (isRFI ? (i.ifc_ps || i.category) : (i.category || i.ifc_ps)) || 'Other';
        if (!byCat.has(key)) byCat.set(key, []);
        byCat.get(key).push(i);
      }
      const num = s => parseInt(String(s).match(/(\d+)/)?.[1] ?? '999');
      for (const [cat, list] of byCat) {
        list.sort((a, b) => String(a.reference || '').localeCompare(String(b.reference || ''), undefined, { numeric: true }));
        groups.push([cat, list]);
      }
      groups.sort((a, b) => num(a[0]) - num(b[0]));
    }
    const colCount = (showRegister ? 8 : 6) + (canEdit ? 1 : 0);
    // Items of a superseded issue are shown but not editable, here as well as
    // on the server -- this table is also used across documents, so the check
    // is per row rather than per screen.
    const rw = i => canEdit && !frozenRegisters.has(i.register_id);
    const editable = rows.filter(rw);
    const allOn = editable.length > 0 && editable.every(i => selected.has(i.id));

    return (
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="bg-gray-50/80 border-b border-gray-100 text-left">
              {/* Inside one ESAP the project is the same on every row and the
                  header already says it, so that column only earns its space
                  in the cross-document view. */}
              {canEdit && (
                <th className="px-3 py-3 w-10">
                  <input type="checkbox" checked={allOn} className="accent-[#1a3c5e]"
                    title={allOn ? 'Clear selection' : 'Select everything shown'}
                    onChange={() => setSelected(s => {
                      const n = new Set(s);
                      editable.forEach(i => allOn ? n.delete(i.id) : n.add(i.id));
                      return n;
                    })} />
                </th>
              )}
              {['Ref', 'Item', ...(showRegister ? ['ESAP / RFI', 'Project'] : []), 'Responsible', 'Deadline', 'Status', ''].map((h, n) => (
                <th key={n} className="px-4 py-3 text-[11px] font-bold text-gray-400 uppercase tracking-wider whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-gray-400 text-sm">
                {hasFilters ? 'Nothing matches these filters.' : 'No items yet.'}
              </td></tr>
            )}
            {(grouped ? groups : [[null, rows]]).map(([cat, list]) => (
              <Fragment key={cat || 'all'}>
                {cat && (
                  <tr className="bg-[#1a3c5e]/[0.06]">
                    <td colSpan={colCount} className="px-4 py-2.5 border-y border-[#1a3c5e]/10">
                      <span className="text-sm font-black text-[#1a3c5e]">{cat}</span>
                      <span className="ml-2 text-xs text-gray-500">
                        {list.length} item{list.length !== 1 ? 's' : ''}
                      </span>
                    </td>
                  </tr>
                )}
                {list.map(i => (
              <tr key={i.id} className={`align-top ${selected.has(i.id) ? 'bg-[#1a3c5e]/[0.05]' : 'hover:bg-amber-50/20'}`}>
                {canEdit && (
                  <td className="px-3 py-3 align-top">
                    <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggleSel(i.id)}
                      disabled={!rw(i)} title={rw(i) ? '' : 'Superseded issue — read-only'}
                      className="accent-[#1a3c5e] mt-1 disabled:opacity-30" />
                  </td>
                )}
                <td className="px-4 py-3 font-mono text-sm font-bold text-[#1a3c5e] whitespace-nowrap align-top">{i.reference || '—'}</td>
                <td className="px-4 py-3 max-w-[620px]">
                  {/* The full action and the full requirement behind it — never clipped */}
                  <p className="text-[15px] leading-relaxed font-semibold text-gray-800">
                    {i.title}
                    {/* What the revision that produced this issue did to the item */}
                    {i.revision_change === 'new' && (
                      <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 align-middle">New this revision</span>
                    )}
                    {i.revision_change === 'changed' && (
                      <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 align-middle">Reworded</span>
                    )}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    {[i.ifc_ps, i.topic, i.lender_comment_ref && `ref ${i.lender_comment_ref}`,
                      !showRegister && i.sub_section_name !== ownSubSection && i.sub_section_name]
                      .filter(Boolean).join(' · ')}
                  </p>
                  {i.description && i.description !== i.title && (
                    <p className="text-[13px] leading-relaxed text-gray-600 mt-1.5">
                      <span className="font-semibold text-gray-500">{isRFI ? 'Reason: ' : 'Required: '}</span>{i.description}
                    </p>
                  )}
                  {i.evidence_reference && (
                    <p className="text-[13px] leading-relaxed text-gray-600 mt-1">
                      <span className="font-semibold text-gray-500">Deliverable: </span>{i.evidence_reference}
                    </p>
                  )}
                  {/* For a request, where the document ended up is the answer */}
                  {i.document_location && (
                    <p className="text-[13px] leading-relaxed text-gray-600 mt-1 break-words">
                      <span className="font-semibold text-gray-500">Filed: </span>{i.document_location}
                    </p>
                  )}
                  {(i.date_requested || i.date_received) && (
                    <p className="text-xs text-gray-500 mt-1">
                      {i.date_requested && `requested ${fmtDate(i.date_requested)}`}
                      {i.date_requested && i.date_received ? ' · ' : ''}
                      {i.date_received && <span className="text-green-700 font-semibold">received {fmtDate(i.date_received)}</span>}
                    </p>
                  )}
                  {i.due_date_text && !/^\d{4}-\d{2}-\d{2}$/.test(i.due_date_text) && (
                    <p className="text-xs text-gray-500 italic mt-1">as written: {i.due_date_text}</p>
                  )}
                </td>
                {showRegister && (
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap align-top">
                    {i.register_name || <span className="text-gray-300">Unfiled</span>}
                  </td>
                )}
                {showRegister && (
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap align-top">
                    {i.project_name}{i.sub_section_name ? <span className="text-gray-400"> — {i.sub_section_name}</span> : ''}
                  </td>
                )}
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <input type="text" list="esg-people" defaultValue={i.assigned_to || ''} placeholder="Unassigned"
                      onBlur={e => e.target.value !== (i.assigned_to || '') && patchItem(i.id, { assigned_to: e.target.value })}
                      className={cellCls + ' w-44'} />
                  ) : <span className="text-xs text-gray-600">{i.assigned_to || '—'}</span>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <input type="date" defaultValue={i.deadline || ''}
                      onChange={e => patchItem(i.id, { deadline: e.target.value })}
                      className={`${cellCls} ${i.is_overdue ? 'text-red-600 font-bold border-red-300' : ''}`} />
                  ) : (
                    <span className={i.is_overdue ? 'text-red-600 font-bold text-xs' : 'text-xs text-gray-600'}>{fmtDate(i.deadline)}</span>
                  )}
                  {i.is_overdue && <span className="ml-1.5 text-[10px] font-bold text-red-600">LATE</span>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <select value={i.status} onChange={e => patchItem(i.id, { status: e.target.value })}
                      className={`px-2 py-1 rounded-full text-xs font-semibold border-0 cursor-pointer ${STATUS_META[i.status]?.bg} ${STATUS_META[i.status]?.text}`}>
                      {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                    </select>
                  ) : <Badge meta={STATUS_META[i.status]} />}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) && (
                    <div className="flex gap-1.5">
                      <button onClick={() => setItemModal(i)} className="px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Edit</button>
                      <button onClick={() => removeItem(i)} className="px-2 py-1 text-xs bg-red-50 text-red-600 rounded-lg hover:bg-red-100">Del</button>
                    </div>
                  )}
                  {canEdit && !rw(i) && <span className="text-[10px] text-gray-400 whitespace-nowrap">read-only</span>}
                </td>
              </tr>
                ))}
              </Fragment>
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
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-lg font-black text-white">{openRegister.pct}%</span>
                  <button onClick={() => setHistoryModal(openRegister)}
                    className="px-3 py-1.5 text-xs font-bold bg-white/15 text-white rounded-lg hover:bg-white/25">History</button>
                  {canEdit && !openRegister.archived && (
                    <>
                      <button onClick={() => setBulkModal(openRegister)}
                        className="px-3 py-1.5 text-xs font-bold bg-white/15 text-white rounded-lg hover:bg-white/25">Paste items</button>
                      <button onClick={() => setItemModal({ register_id: openRegister.id, project_id: openRegister.project_id, sub_section_id: openRegister.sub_section_id })}
                        className="px-3 py-1.5 text-xs font-bold bg-[#FFD700] text-[#1a3c5e] rounded-lg hover:bg-[#e6c200]">+ Item</button>
                      {/* Only the latest issue can be reissued — otherwise the history forks */}
                      {!supersededBy(openRegister) && (
                        <button onClick={() => setRevisionModal(openRegister)}
                          className="px-3 py-1.5 text-xs font-bold bg-white text-[#1a3c5e] rounded-lg hover:bg-blue-50">New revision</button>
                      )}
                      <button onClick={() => setRegisterModal(openRegister)}
                        className="px-3 py-1.5 text-xs font-bold bg-white/15 text-white rounded-lg hover:bg-white/25">Edit</button>
                    </>
                  )}
                  {canEdit && (
                    <button onClick={() => removeRegister(openRegister)}
                      className="px-3 py-1.5 text-xs font-bold bg-red-500/80 text-white rounded-lg hover:bg-red-500">Delete</button>
                  )}
                </div>
              </div>

              {/* One document, several issues — Rev1, Rev2, Rev3 as tabs */}
              {openChain.length > 1 && (
                <div className="px-5 py-2.5 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1">Versions</span>
                  {openChain.map((v, i) => {
                    const on = v.id === openRegister.id;
                    return (
                      <button key={v.id} onClick={() => openVersion(v)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                          on ? 'bg-[#1a3c5e] text-white shadow-sm'
                             : 'bg-white text-gray-600 border border-gray-200 hover:border-[#1a3c5e]/40 hover:text-[#1a3c5e]'}`}>
                        {v.revision || `Issue ${i + 1}`}
                        <span className={`ml-1.5 font-semibold ${on ? 'text-blue-200' : 'text-gray-400'}`}>
                          {v.pct}% · {v.total}
                        </span>
                        {!v.archived && (
                          <span className={`ml-1.5 px-1 py-0.5 rounded text-[9px] ${on ? 'bg-white/20' : 'bg-emerald-100 text-emerald-700'}`}>
                            current
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {openRegister.archived && (
                <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-amber-800">
                    Earlier version{supersededBy(openRegister) ? `, replaced by ${supersededBy(openRegister).revision || supersededBy(openRegister).name}` : ''} — read-only.
                  </span>
                  <span className="text-xs text-amber-700">
                    It stays here as the record of what was agreed at the time.
                  </span>
                  {canEdit && (
                    <button onClick={() => toggleLock(openRegister)}
                      className="ml-auto px-3 py-1.5 text-xs font-bold bg-white text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-blue-50">
                      Unlock to correct it
                    </button>
                  )}
                </div>
              )}

              {/* Unlocked older version: editable again, and one click to re-freeze */}
              {!openRegister.archived && supersededBy(openRegister) && (
                <div className="px-5 py-3 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-emerald-800">
                    Unlocked — you are editing an earlier version, replaced by {supersededBy(openRegister).revision || supersededBy(openRegister).name}.
                  </span>
                  {canEdit && (
                    <button onClick={() => toggleLock(openRegister)}
                      className="ml-auto px-3 py-1.5 text-xs font-bold bg-white text-emerald-800 border border-emerald-300 rounded-lg hover:bg-emerald-100">
                      Lock it again
                    </button>
                  )}
                </div>
              )}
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

              {/* One document, several sheets — shown as tabs */}
              {parts.length > 1 && (
                <div className="px-5 pt-4 flex gap-1 border-b border-gray-100 flex-wrap">
                  {[null, ...parts].map(p => {
                    const list = p ? openItems.filter(i => i.part === p) : openItems;
                    const on = (activePart || null) === p;
                    return (
                      <button key={p || 'all'} onClick={() => setActivePart(p)}
                        className={`px-4 py-2 text-sm font-semibold rounded-t-lg border-b-2 transition-colors ${
                          on ? 'border-[#1a3c5e] text-[#1a3c5e]' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
                        {p || 'All'}
                        <span className="ml-1.5 text-xs font-normal text-gray-400">{list.length} · {pctOf(list)}%</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Narrow a long list without leaving the document */}
              <div className="px-5 py-3 flex flex-wrap gap-2 items-center border-b border-gray-100 bg-gray-50/40">
                <input type="text" value={docSearch} onChange={e => setDocSearch(e.target.value)}
                  placeholder="Search in this document..."
                  className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg flex-1 min-w-[200px] max-w-md" />
                <select value={docStatus} onChange={e => setDocStatus(e.target.value)}
                  className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg bg-white">
                  <option value="">All statuses</option>
                  <option value="open">Still open</option>
                  <option value="late">Overdue</option>
                  {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                </select>
                {(docSearch || docStatus) && (
                  <button onClick={() => { setDocSearch(''); setDocStatus(''); }}
                    className="px-3 py-1.5 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50">Clear</button>
                )}
                <span className="ml-auto text-xs text-gray-400">
                  {shownItems.length === partItems.length
                    ? `${partItems.length} item${partItems.length !== 1 ? 's' : ''}`
                    : `${shownItems.length} of ${partItems.length}`}
                </span>
              </div>

              <ItemTable rows={shownItems} showRegister={false} grouped docType={openRegister.type} ownSubSection={openRegister.sub_section_name} />
            </div>
          </div>
        )}

        {/* ══════ REGISTERS ══════ */}
        {!loading && !openRegister && tab === 'registers' && (
          <div className="space-y-4">
            {/* Narrow the shelf to one project or section */}
            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm px-5 py-3.5 flex flex-wrap gap-2 items-center">
              <span className="text-xs font-bold text-gray-400 uppercase tracking-wider mr-1">Show</span>
              <select value={docFilters.project_id} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white min-w-[150px]"
                onChange={e => setDocFilters(f => ({ ...f, project_id: e.target.value, subIds: [] }))}>
                <option value="">All projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <MultiSelectDropdown label="Sections" groups={docSubGroups} selected={docFilters.subIds}
                onChange={v => setDocFilters(f => ({ ...f, subIds: v }))} emptyText="No sections yet." />
              <select value={docFilters.type} className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
                onChange={e => setDocFilters(f => ({ ...f, type: e.target.value }))}>
                <option value="">All types</option>
                {[...new Set(registers.map(r => r.type))].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {docFiltersOn && (
                <button onClick={() => setDocFilters({ project_id: '', subIds: [], type: '' })}
                  className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50">Clear</button>
              )}
              <span className="ml-auto text-xs text-gray-400">
                {visibleRegisters.length} document{visibleRegisters.length !== 1 ? 's' : ''}
                {registers.length > visibleRegisters.length &&
                  ` · ${registers.length - visibleRegisters.length} earlier version${registers.length - visibleRegisters.length !== 1 ? 's' : ''} inside them`}
              </span>
            </div>

            {visibleRegisters.length === 0 && (
              <div className="bg-white rounded-2xl border border-amber-100 p-12 text-center">
                <p className="text-gray-500 font-semibold">
                  {registers.length === 0 ? 'No documents yet.' : 'Nothing matches these filters.'}
                </p>
                <p className="text-sm text-gray-400 mt-1">
                  {registers.length === 0 && canEdit
                    ? 'Create one with "+ New ESAP / RFI", then paste in its items and share them out.'
                    : registers.length === 0 ? 'Nothing has been created yet.' : 'Try widening the project or section.'}
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {visibleRegisters.map(r => {
                const st = typeStyle(r.type);
                return (
                  <button key={r.id} onClick={() => { setOpenRegister(r); setActivePart(null); setDocSearch(''); setDocStatus(''); clearSel(); }}
                    className="group text-left bg-white rounded-2xl border border-gray-200/80 shadow-sm hover:shadow-md hover:border-[#1a3c5e]/30 transition-all overflow-hidden flex">
                    <div className={`w-1.5 flex-shrink-0 ${st.accent}`} />
                    <div className="flex-1 min-w-0 p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold tracking-wide ${st.chip}`}>{r.type}</span>
                            {r.report_number && <span className="font-mono text-[11px] text-gray-500">{r.report_number}</span>}
                            {r.revision && <span className="text-[11px] text-gray-400">{r.revision}</span>}
                            {r.phase && <span className="text-[11px] text-gray-400">· {r.phase}</span>}
                            {chainOf(r).length > 1 && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#1a3c5e]/10 text-[#1a3c5e]">
                                {chainOf(r).length} versions
                              </span>
                            )}
                          </div>
                          <p className="text-[17px] font-bold text-[#1a3c5e] leading-snug group-hover:underline decoration-[#1a3c5e]/30">
                            {r.name}
                          </p>
                          <p className="text-sm text-gray-500 mt-1">
                            {r.project_name}{r.sub_section_name ? ` · ${r.sub_section_name}` : ''}
                            {r.period_start ? ` · ${fmtDate(r.period_start)} – ${fmtDate(r.period_end)}` : ''}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-3xl font-black text-[#1a3c5e] leading-none">{r.pct}<span className="text-lg">%</span></p>
                          <p className="text-[11px] text-gray-400 mt-1">{r.complete}/{r.total}</p>
                        </div>
                      </div>

                      <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden my-3.5">
                        <div className={`h-full rounded-full ${barColor(r.pct)} transition-all`} style={{ width: `${r.pct}%` }} />
                      </div>

                      {(r.iesc || r.lenders?.length) && (
                        <p className="text-xs text-gray-500 mb-2.5 truncate">
                          {r.iesc && <>IESC <span className="font-semibold text-gray-600">{r.iesc}</span></>}
                          {r.iesc && r.lenders?.length ? ' · ' : ''}
                          {r.lenders?.length ? <>Lenders <span className="font-semibold text-gray-600">
                            {r.lenders.slice(0, 3).join(', ')}{r.lenders.length > 3 ? ` +${r.lenders.length - 3}` : ''}</span></> : ''}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-xs">
                          {r.overdue > 0
                            ? <span className="text-red-600 font-bold">{r.overdue} overdue</span>
                            : <span className="text-gray-400">on track</span>}
                          {r.due_date && <span className="text-gray-400 ml-2">due {fmtDate(r.due_date)}</span>}
                        </span>
                        <Assignees names={r.owners} />
                      </div>
                    </div>
                  </button>
                );
              })}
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
              <MultiSelectDropdown label="Sub-sections" groups={subGroups} selected={filters.subIds}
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

        {/* ══════ MANAGE ══════ */}
        {!loading && !openRegister && tab === 'manage' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {[
              { kind: 'lender', title: 'Lenders', hint: 'Who is financing. A document usually names several.',
                rows: parties.filter(p => p.kind === 'lender'), field: 'lender' },
              { kind: 'iesc', title: 'IESCs', hint: "The independent E&S consultants who review on the lenders' behalf.",
                rows: parties.filter(p => p.kind === 'iesc'), field: 'iesc' },
            ].map(g => (
              <div key={g.kind} className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">{g.title}</p>
                <p className="text-xs text-gray-400 mt-1 mb-3">{g.hint}</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {g.rows.length === 0 && <span className="text-xs text-gray-400 italic">None yet.</span>}
                  {g.rows.map(p => (
                    <span key={p.id} className="inline-flex items-center gap-2 px-2.5 py-1 bg-slate-100 rounded-lg text-xs font-semibold text-slate-700">
                      {p.name}
                      {canEdit && <button onClick={() => removeParty(p)} className="text-slate-400 hover:text-red-600">×</button>}
                    </span>
                  ))}
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <input value={newParty[g.field]} onChange={e => setNewParty(s => ({ ...s, [g.field]: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') { addParty(g.kind, newParty[g.field]); setNewParty(s => ({ ...s, [g.field]: '' })); } }}
                      placeholder={g.kind === 'lender' ? 'e.g. EBID' : 'e.g. Earth Active'}
                      className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg flex-1" />
                    <button onClick={() => { addParty(g.kind, newParty[g.field]); setNewParty(s => ({ ...s, [g.field]: '' })); }}
                      className="px-3 py-1.5 text-xs font-semibold text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-[#1a3c5e]/5">
                      + Add
                    </button>
                  </div>
                )}
              </div>
            ))}

            <div className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Document types</p>
              <p className="text-xs text-gray-400 mt-1 mb-3">ESAP, ESDD RFI, SMR and anything else you receive.</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {types.map(t => (
                  <span key={t.id} className="px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold text-[#1a3c5e]">
                    {t.name}
                  </span>
                ))}
              </div>
              {isAdmin && (
                <div className="flex gap-2">
                  <input value={newParty.type} onChange={e => setNewParty(s => ({ ...s, type: e.target.value }))}
                    onKeyDown={e => { if (e.key === 'Enter') { addType(newParty.type); setNewParty(s => ({ ...s, type: '' })); } }}
                    placeholder="e.g. Lender covenant"
                    className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg flex-1" />
                  <button onClick={() => { addType(newParty.type); setNewParty(s => ({ ...s, type: '' })); }}
                    className="px-3 py-1.5 text-xs font-semibold text-[#1a3c5e] border border-[#1a3c5e]/30 rounded-lg hover:bg-[#1a3c5e]/5">
                    + Add
                  </button>
                </div>
              )}
              <p className="mt-4 text-xs text-gray-400">
                Projects and sub-sections live in <strong>Settings</strong> — they are shared with grievances and construction.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Set an owner, a date or a status across everything ticked */}
      {canEdit && selected.size > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#1a3c5e] text-white shadow-2xl">
          <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center gap-3">
            <span className="text-sm font-black whitespace-nowrap">
              {selected.size} selected
            </span>
            <input type="text" list="esg-people" value={bulk.assigned_to} placeholder="Assign to..."
              onChange={e => setBulk(b => ({ ...b, assigned_to: e.target.value }))}
              className="px-3 py-1.5 text-sm rounded-lg text-gray-800 min-w-[190px]" />
            <input type="date" value={bulk.deadline}
              onChange={e => setBulk(b => ({ ...b, deadline: e.target.value }))}
              className="px-3 py-1.5 text-sm rounded-lg text-gray-800" />
            <select value={bulk.status} onChange={e => setBulk(b => ({ ...b, status: e.target.value }))}
              className="px-3 py-1.5 text-sm rounded-lg text-gray-800">
              <option value="">Leave status</option>
              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
            </select>
            <button onClick={applyBulk} disabled={bulkBusy}
              className="px-4 py-1.5 text-sm font-bold bg-[#FFD700] text-[#1a3c5e] rounded-lg hover:bg-[#e6c200] disabled:opacity-50">
              {bulkBusy ? 'Applying...' : 'Apply to all selected'}
            </button>
            <button onClick={clearSel} className="px-3 py-1.5 text-sm font-semibold text-blue-100 hover:text-white">
              Cancel
            </button>
            <span className="ml-auto text-xs text-blue-200/80 hidden sm:block">
              Only the fields you fill in are changed.
            </span>
          </div>
        </div>
      )}

      {registerModal && (
        <RegisterModal register={registerModal.id ? registerModal : null} projects={projects} types={types}
          parties={parties}
          onClose={() => setRegisterModal(null)}
          onSaved={async () => { await reload(); if (openRegister) setOpenRegister(null); }} />
      )}
      {itemModal && (
        <ItemModal item={itemModal.id ? itemModal : null} registerId={itemModal.register_id}
          registerType={itemModal.register_type || openRegister?.type}
          projects={projects} people={people}
          onClose={() => setItemModal(null)} onSaved={reload} />
      )}
      {bulkModal && (
        <BulkAddModal register={bulkModal} onClose={() => setBulkModal(null)} onSaved={reload} />
      )}
      {revisionModal && (
        <RevisionModal register={revisionModal} onClose={() => setRevisionModal(null)}
          onSaved={async res => {
            flash('success',
              `${res.register.revision || 'New revision'} created — ${res.added} added, ${res.changed} reworded, ${res.carried} carried over, ${res.removed} dropped.`);
            await reload();
            // Land on the new issue, not the one that was just frozen
            setOpenRegister(res.register);
            setActivePart(null); clearSel();
          }} />
      )}
      {historyModal && (
        <HistoryModal register={historyModal} onClose={() => setHistoryModal(null)}
          onOpen={id => {
            const r = registers.find(x => x.id === id);
            if (r) { setOpenRegister(r); setActivePart(null); clearSel(); }
          }} />
      )}
    </div>
  );
}
