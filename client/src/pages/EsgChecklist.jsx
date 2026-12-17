import { useState, useEffect, useCallback, Fragment } from 'react';
import api from '../api';
import { csvRow } from '../lib/csv';
import MultiSelectDropdown from '../components/MultiSelectDropdown';
import {
  Page, PageHeader, Card, CardHead, Stat, Toolbar, Tabs, selectCls,
  Note, Empty, Bar, Btn, Pill, Th, Glyph, C, ICON, BAR_TARGET } from '../components/ui';

// Wording follows the Pre-FC ESAP Tracker's own status column.
// The colour says what the status means, not which status it is: an item that
// has not been started, is being worked on, or whose evidence has gone to the
// lenders is a plain count with no judgement in it, so it stays neutral. Only
// closing an item out is good news.
const STATUS_META = {
  not_started: { label: 'Not Started',        bg: 'bg-[#faf3e0] ring-1 ring-inset ring-[#ebdcc0]', text: 'text-[#1E1C10]', tone: 'navy'  },
  in_progress: { label: 'In Progress',        bg: 'bg-[#faf3e0] ring-1 ring-inset ring-[#ebdcc0]', text: 'text-[#1E1C10]', tone: 'navy'  },
  submitted:   { label: 'Evidence Submitted', bg: 'bg-[#faf3e0] ring-1 ring-inset ring-[#ebdcc0]', text: 'text-[#1E1C10]', tone: 'navy'  },
  complete:    { label: 'Complete / Closed',  bg: 'bg-[#ecfdf5] ring-1 ring-inset ring-[#a7f3d0]', text: 'text-[#10b981]', tone: 'green' },
  na:          { label: 'N/A',                bg: 'bg-[#faf3e0] ring-1 ring-inset ring-[#ebdcc0]', text: 'text-[#74777C]', tone: 'navy'  },
};
// A missed deadline outranks the stage the item reached: the chip turns red
// while its label still says how far the work got. Complete and N/A are never late.
const LATE_META = { bg: 'bg-[#fee2e2] ring-1 ring-inset ring-[#fecaca]', text: 'text-[#dc2626]', tone: 'red' };
const statusMeta = i => {
  const m = STATUS_META[i.status];
  return m && i.is_overdue && i.status !== 'complete' && i.status !== 'na' ? { ...m, ...LATE_META } : m;
};
const STATUS_ORDER = ['not_started', 'in_progress', 'submitted', 'complete', 'na'];
const PRIORITIES = { high: 'High', medium: 'Medium', low: 'Low' };
// The share of items expected to be closed out. A completion figure is measured
// against this, so its colour follows the number instead of being fixed green.

// Each kind of document gets its own colour so the list reads at a glance.
const TYPE_STYLE = {
  ESAP:       { color: '#4f46e5', icon: ICON.shield },
  'ESDD RFI': { color: '#b45309', icon: ICON.doc    },
  SMR:        { color: '#0f766e', icon: ICON.chart  },
};
const typeStyle = t => TYPE_STYLE[t] || { color: C.navy, icon: ICON.doc };

const IFC_PS = ['PS1', 'PS2', 'PS3', 'PS4', 'PS5', 'PS6', 'PS7', 'PS8'];
// "FC Status" column on the ESAP tracker
const FC_STATUSES = ['Pre-FC', 'New Pre-FC', 'Retained (Post-FC)', 'Post-FC'];
const PHASES = ['Pre-FC', 'Post-FC', 'Construction Phase', 'Operations Phase'];

// White on a grey control border, so a field reads as a field without tinting
// the surface it sits on.
const inputCls = 'w-full px-3 py-2 text-[13px] rounded-lg border bg-white border-[#d9ccb2] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';
const cellCls  = 'px-2 py-1.5 text-[13px] rounded-lg border bg-white border-[#d9ccb2] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';

const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const daysUntil = d => Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);

function Badge({ meta }) {
  if (!meta) return <span className="text-xs" style={{ color: C.faint }}>—</span>;
  return <Pill tone={meta.tone}>{meta.label}</Pill>;
}

function Modal({ title, subtitle, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 bg-[#1E1C10]/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className={`bg-white rounded-xl shadow-[0_20px_40px_-12px_rgba(16,24,40,0.25)] border w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[90vh] overflow-y-auto`}
        style={{ borderColor: C.line }} onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-5 pb-4 border-b" style={{ borderColor: C.line2 }}>
          <p className="text-[15px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>{title}</p>
          {subtitle && <p className="text-[12px] mt-0.5" style={{ color: C.muted }}>{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({ label, required, hint, children }) {
  return (
    <div>
      <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5" style={{ color: C.muted }}>
        {label} {required && <span className="text-[#ef4444]">*</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] mt-1" style={{ color: C.faint }}>{hint}</p>}
    </div>
  );
}

function Assignees({ names }) {
  if (!names?.length) return <span className="text-[11px]" style={{ color: C.faint }}>Nobody assigned</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {names.slice(0, 4).map(n => (
        <span key={n} className="px-2 py-0.5 rounded text-[11px] font-medium"
          style={{ background: C.sand, color: C.muted, border: `1px solid ${C.line}` }}>
          {n.split('@')[0]}
        </span>
      ))}
      {names.length > 4 && <span className="text-[11px]" style={{ color: C.muted }}>+{names.length - 4}</span>}
    </div>
  );
}

// The document's own badge: its type, in that type's colour.
function TypeChip({ type }) {
  const st = typeStyle(type);
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold tracking-wide text-white"
      style={{ background: st.color }}>
      <Glyph d={st.icon} className="w-3 h-3" stroke={2.25} />
      {type}
    </span>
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
        <div className="rounded-xl border border-[#ebdcc0] bg-[#efe8d5] p-4 space-y-3">
          <p className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em]">Who it involves</p>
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

        {error && <p className="text-xs text-[#dc2626]">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
        <button onClick={save} disabled={saving}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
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
        <div className="rounded-xl border border-[#ebdcc0] bg-[#efe8d5] p-4 space-y-3">
          <p className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em]">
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

        {error && <p className="text-xs text-[#dc2626]">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
        <button onClick={save} disabled={saving}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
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
        <p className="text-xs text-[#74777C] tabular-nums">{lines.length} item{lines.length !== 1 ? 's' : ''} will be added.</p>
        {error && <p className="text-xs text-[#dc2626]">{error}</p>}
      </div>
      <div className="px-6 pb-5 flex gap-3 justify-end">
        <button onClick={onClose} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
        <button onClick={save} disabled={saving || !lines.length}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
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

  // What the reissue does to a line is information, not a verdict: an added
  // item is neither good nor bad news, so it reads as a label. Only a reworded
  // requirement asks the reader to go and check something.
  const TAG = {
    new:     ['New',      'bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]', '#2563eb'],
    changed: ['Reworded', 'bg-[#fffbeb] text-[#d97706] ring-[#fde68a]', '#f59e0b'],
    carried: ['Unchanged', 'bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0]', '#152238'],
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
                className="rounded-lg border border-[#d9ccb2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] disabled:opacity-40">
                Start from the current list ({oldItems.length})
              </button>
              <label className="flex items-center gap-1.5 text-xs text-[#1E1C10] cursor-pointer">
                <input type="checkbox" checked={!meta.archive_previous} className="accent-[#152238]"
                  onChange={e => setMeta(m => ({ ...m, archive_previous: !e.target.checked }))} />
                Keep {register.revision || 'the current version'} editable too
              </label>
            </div>
            <p className="text-xs text-[#74777C]">
              {register.name} currently has <span className="font-semibold">{oldItems.length}</span> item
              {oldItems.length !== 1 ? 's' : ''}. Their progress will be brought forward wherever the item survives.
            </p>
            {error && <p className="text-xs text-[#dc2626]">{error}</p>}
          </div>
          <div className="px-6 pb-5 flex gap-3 justify-end">
            <button onClick={onClose} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Cancel</button>
            <button onClick={reconcile} disabled={!text.trim()}
              className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
              Compare with the current issue
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="px-6 py-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-[#ebdcc0] rounded-lg border border-[#ebdcc0] bg-[#efe8d5]">
              {/* A diff, not a scorecard: added is neutral information, and the
                  two that ask the reader to check something read as warnings. */}
              {[['Added', count('new'), 'text-[#1d4ed8]'],
                ['Reworded', count('changed'), 'text-[#d97706]'],
                ['Unchanged', count('carried'), 'text-[#1E1C10]'],
                ['Dropped', removed.length, 'text-[#d97706]']].map(([label, n, cls]) => (
                <div key={label} className="px-4 py-3.5 min-w-0">
                  <p className={`text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums ${cls}`}>{n}</p>
                  <p className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] truncate mt-1.5">{label}</p>
                </div>
              ))}
            </div>

            <div className="overflow-hidden rounded-lg border border-[#ebdcc0] max-h-[38vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#faf3e0] sticky top-0">
                  <tr className="border-b border-[#ebdcc0] text-left text-[#74777C]">
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] w-20">Ref</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em]">Item in the new issue</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] w-24">Change</th>
                    <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] w-64">Continues</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5dcbf]">
                  {plan.map((r, i) => (
                    <tr key={i} className="align-top transition hover:bg-[#efe8d5]">
                      <td className="px-4 py-3 font-mono text-[13px] text-[#74777C] tabular-nums">{r.reference || '—'}</td>
                      <td className="px-4 py-3 text-[13px] text-[#1E1C10]">{r.title}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset ${TAG[r.action][1]}`}>
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: TAG[r.action][2] }} />
                          {TAG[r.action][0]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <select value={r.carried_from_id || ''} onChange={e => relink(i, e.target.value)}
                          className="w-full px-2 py-1 text-[11px] border border-[#d9ccb2] rounded-lg bg-white text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10">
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

            {/* Worth checking before confirming, but nothing is lost: red is
                kept for a missed deadline, so this reads as a warning. */}
            {removed.length > 0 && (
              <div className="rounded-xl border border-[#fde68a] bg-[#fffbeb] px-4 py-3">
                <p className="text-xs font-semibold text-[#d97706] mb-1 tabular-nums">
                  {removed.length} item{removed.length !== 1 ? 's' : ''} in {register.revision || 'the current issue'} not
                  carried into this one
                </p>
                <p className="text-[11px] text-[#d97706]/90 leading-relaxed">
                  {removed.slice(0, 6).map(o => [o.reference, o.title].filter(Boolean).join(' — ')).join(' · ')}
                  {removed.length > 6 ? ` · +${removed.length - 6} more` : ''}
                </p>
                <p className="text-[11px] text-[#74777C] mt-1.5">
                  They stay visible in the superseded issue. If one should continue, pick it in the “Continues” column above.
                </p>
              </div>
            )}

            <p className="text-xs text-[#74777C]">
              Confirming creates {meta.revision || 'the new revision'} with these {plan.length} items
              {meta.archive_previous
                ? <> and locks {register.revision || 'the current version'} as read-only — you can unlock it again at any time.</>
                : <> and leaves {register.revision || 'the current version'} editable.</>}
            </p>
            {error && <p className="text-xs text-[#dc2626]">{error}</p>}
          </div>
          <div className="px-6 pb-5 flex gap-3 justify-end">
            <button onClick={() => setStep('paste')} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Back</button>
            <button onClick={save} disabled={busy}
              className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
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
        {error && <p className="text-xs text-[#dc2626]">{error}</p>}
        {!chain && !error && <p className="text-[13px] text-[#74777C]">Loading…</p>}
        {chain?.length === 1 && (
          <p className="text-xs text-[#74777C]">
            This is the first issue — nothing has superseded it yet.
          </p>
        )}
        {chain?.map((r, idx) => (
          <div key={r.id} className={`rounded-xl border px-4 py-3 ${r.id === register.id ? 'border-[#152238]/40 bg-[#152238]/5' : 'border-[#ebdcc0]'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[13px] font-semibold text-[#152238]">{r.revision || `Issue ${idx + 1}`}</span>
                {r.archived
                  ? <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset bg-[#faf3e0] text-[#1E1C10] ring-[#ebdcc0]"><span className="h-1.5 w-1.5 rounded-full bg-[#152238]" />Superseded</span>
                  /* Which issue is live is a label, not an achievement */
                  : <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]"><span className="h-1.5 w-1.5 rounded-full bg-[#2563eb]" />Current</span>}
                <span className="text-xs text-[#74777C] tabular-nums">{r.issued_date ? fmtDate(r.issued_date) : 'no issue date'}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#74777C] tabular-nums">{r.complete}/{r.total} · {r.pct}%</span>
                {r.id !== register.id && (
                  <button onClick={() => { onOpen(r.id); onClose(); }}
                    className="text-xs font-semibold text-[#152238] hover:underline">Open</button>
                )}
              </div>
            </div>
            {idx > 0 && (
              <div className="mt-2 space-y-1 text-[11px] leading-relaxed">
                <p><span className="font-semibold text-[#1d4ed8] tabular-nums">{r.added.length} added</span>
                  {r.added.length > 0 && <span className="text-[#74777C]"> — {names(r.added.slice(0, 4))}{r.added.length > 4 ? ` · +${r.added.length - 4}` : ''}</span>}</p>
                <p><span className="font-semibold text-[#d97706] tabular-nums">{r.changed.length} reworded</span>
                  {r.changed.length > 0 && <span className="text-[#74777C]"> — {names(r.changed.slice(0, 4))}{r.changed.length > 4 ? ` · +${r.changed.length - 4}` : ''}</span>}</p>
                <p><span className="font-semibold text-[#d97706] tabular-nums">{r.removed.length} dropped</span>
                  {r.removed.length > 0 && <span className="text-[#74777C]"> — {names(r.removed.slice(0, 4))}{r.removed.length > 4 ? ` · +${r.removed.length - 4}` : ''}</span>}</p>
                <p className="text-[#74777C] tabular-nums">{r.carried} carried over unchanged</p>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="px-6 pb-5 flex justify-end">
        <button onClick={onClose} className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Close</button>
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
    const rows = [csvRow(cols), ...items.map(i => csvRow(cols.map(c => i[c] ?? '')))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `esg-checklist-${today()}.csv`;
    a.click();
  }

  // A red dot where something is late, so the tab itself says where to look.
  const TABS = [
    { key: 'registers', label: `Documents (${registers.length})` },
    { key: 'items',     label: `All items (${items.length})`, dot: totals.overdue > 0 ? '#ef4444' : undefined },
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
        <table className="min-w-full text-[13px]">
          <thead>
            <tr className="text-left">
              {/* Inside one ESAP the project is the same on every row and the
                  header already says it, so that column only earns its space
                  in the cross-document view. */}
              {canEdit && (
                <th className="px-3 py-2.5 w-10" style={{ background: C.sand }}>
                  <input type="checkbox" checked={allOn} className="accent-[#152238]"
                    title={allOn ? 'Clear selection' : 'Select everything shown'}
                    onChange={() => setSelected(s => {
                      const n = new Set(s);
                      editable.forEach(i => allOn ? n.delete(i.id) : n.add(i.id));
                      return n;
                    })} />
                </th>
              )}
              {['Ref', 'Item', ...(showRegister ? ['ESAP / RFI', 'Project'] : []), 'Responsible', 'Deadline', 'Status', ''].map((h, n) => (
                <Th key={n} className="whitespace-nowrap">{h}</Th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: C.line2 }}>
            {rows.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-12 text-center text-[13px]" style={{ color: C.muted }}>
                {hasFilters ? 'Nothing matches these filters.' : 'No items yet.'}
              </td></tr>
            )}
            {(grouped ? groups : [[null, rows]]).map(([cat, list]) => (
              <Fragment key={cat || 'all'}>
                {cat && (
                  <tr>
                    <td colSpan={colCount} className="px-4 py-2.5 border-y"
                      style={{ background: C.sand2, borderColor: C.line }}>
                      <span className="text-[13px] font-semibold tracking-[-0.01em]" style={{ color: C.navy }}>{cat}</span>
                      <span className="ml-2 text-[12px] tabular-nums" style={{ color: C.muted }}>
                        {list.length} item{list.length !== 1 ? 's' : ''}
                      </span>
                    </td>
                  </tr>
                )}
                {list.map(i => (
              <tr key={i.id} className={`align-top transition ${selected.has(i.id) ? 'bg-[#eff6ff]' : 'hover:bg-[#efe8d5]'}`}>
                {canEdit && (
                  <td className="px-3 py-3 align-top">
                    <input type="checkbox" checked={selected.has(i.id)} onChange={() => toggleSel(i.id)}
                      disabled={!rw(i)} title={rw(i) ? '' : 'Superseded issue — read-only'}
                      className="accent-[#152238] mt-1 disabled:opacity-30" />
                  </td>
                )}
                <td className="px-4 py-3 font-mono text-[13px] font-semibold text-[#152238] tabular-nums whitespace-nowrap align-top">{i.reference || '—'}</td>
                {/* A min as well as a max: with eight other columns the
                    browser would otherwise squeeze the wording to one word
                    per line. */}
                <td className="px-4 py-3 min-w-[340px] max-w-[620px]">
                  {/* The full action and the full requirement behind it — never clipped */}
                  <p className="text-[15px] leading-relaxed font-semibold text-[#1E1C10]">
                    {i.title}
                    {/* What the revision that produced this issue did to the item */}
                    {i.revision_change === 'new' && (
                      <span className="ml-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe] align-middle"><span className="h-1.5 w-1.5 rounded-full bg-[#2563eb]" />New this revision</span>
                    )}
                    {i.revision_change === 'changed' && (
                      <span className="ml-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ring-1 ring-inset bg-[#fffbeb] text-[#d97706] ring-[#fde68a] align-middle"><span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]" />Reworded</span>
                    )}
                  </p>
                  <p className="text-xs text-[#74777C] mt-1">
                    {[i.ifc_ps, i.topic, i.lender_comment_ref && `ref ${i.lender_comment_ref}`,
                      !showRegister && i.sub_section_name !== ownSubSection && i.sub_section_name]
                      .filter(Boolean).join(' · ')}
                  </p>
                  {i.description && i.description !== i.title && (
                    <p className="text-[13px] leading-relaxed text-[#1E1C10] mt-1.5">
                      <span className="font-semibold text-[#74777C]">{isRFI ? 'Reason: ' : 'Required: '}</span>{i.description}
                    </p>
                  )}
                  {i.evidence_reference && (
                    <p className="text-[13px] leading-relaxed text-[#1E1C10] mt-1">
                      <span className="font-semibold text-[#74777C]">Deliverable: </span>{i.evidence_reference}
                    </p>
                  )}
                  {/* For a request, where the document ended up is the answer */}
                  {i.document_location && (
                    <p className="text-[13px] leading-relaxed text-[#1E1C10] mt-1 break-words">
                      <span className="font-semibold text-[#74777C]">Filed: </span>{i.document_location}
                    </p>
                  )}
                  {(i.date_requested || i.date_received) && (
                    <p className="text-xs text-[#74777C] mt-1 tabular-nums">
                      {i.date_requested && `requested ${fmtDate(i.date_requested)}`}
                      {i.date_requested && i.date_received ? ' · ' : ''}
                      {i.date_received && <span className="text-[#10b981] font-semibold tabular-nums">received {fmtDate(i.date_received)}</span>}
                    </p>
                  )}
                  {i.due_date_text && !/^\d{4}-\d{2}-\d{2}$/.test(i.due_date_text) && (
                    <p className="text-xs text-[#74777C] italic mt-1 tabular-nums">as written: {i.due_date_text}</p>
                  )}
                </td>
                {showRegister && (
                  <td className="px-4 py-3 text-xs text-[#74777C] whitespace-nowrap align-top">
                    {i.register_name || <span className="text-[#8c826e]">Unfiled</span>}
                  </td>
                )}
                {showRegister && (
                  <td className="px-4 py-3 text-xs text-[#74777C] whitespace-nowrap align-top">
                    {i.project_name}{i.sub_section_name ? <span className="text-[#74777C]"> — {i.sub_section_name}</span> : ''}
                  </td>
                )}
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <input type="text" list="esg-people" defaultValue={i.assigned_to || ''} placeholder="Unassigned"
                      onBlur={e => e.target.value !== (i.assigned_to || '') && patchItem(i.id, { assigned_to: e.target.value })}
                      className={cellCls + ' w-44'} />
                  ) : <span className="text-xs text-[#1E1C10]">{i.assigned_to || '—'}</span>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <input type="date" defaultValue={i.deadline || ''}
                      onChange={e => patchItem(i.id, { deadline: e.target.value })}
                      className={`${cellCls} ${i.is_overdue ? 'text-[#dc2626] font-semibold border-[#fecaca]' : ''}`} />
                  ) : (
                    <span className={i.is_overdue ? 'text-[#dc2626] font-semibold text-xs tabular-nums' : 'text-xs text-[#1E1C10] tabular-nums'}>{fmtDate(i.deadline)}</span>
                  )}
                  {i.is_overdue && <span className="ml-1.5 text-[10px] font-semibold text-[#dc2626]">LATE</span>}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) ? (
                    <select value={i.status} onChange={e => patchItem(i.id, { status: e.target.value })}
                      className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium border-0 cursor-pointer ${statusMeta(i)?.bg} ${statusMeta(i)?.text}`}>
                      {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                    </select>
                  ) : <Badge meta={statusMeta(i)} />}
                </td>
                <td className="px-4 py-3 whitespace-nowrap align-top">
                  {rw(i) && (
                    <div className="flex gap-1.5">
                      <button onClick={() => setItemModal(i)} className="px-2 py-1 text-xs font-semibold rounded-lg border border-[#d9ccb2] bg-white text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">Edit</button>
                      <button onClick={() => removeItem(i)} className="px-2 py-1 text-xs font-semibold rounded-lg border border-[#fecaca] bg-white text-[#dc2626] shadow-sm transition hover:bg-[#fee2e2]">Del</button>
                    </div>
                  )}
                  {canEdit && !rw(i) && <span className="text-[10px] text-[#74777C] whitespace-nowrap">read-only</span>}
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
    <Page wide>
        <datalist id="esg-people">{people.map(p => <option key={p.username} value={p.username} />)}</datalist>

        <PageHeader title="ESG Check-list"
          subtitle="ESAPs and ESDD requests — every item with a responsible person and a deadline">
          <Btn onClick={exportCSV} icon={ICON.download}>Export CSV</Btn>
          {canEdit && (
            <Btn tone="primary" onClick={() => setRegisterModal({})} icon={ICON.plus}>New ESAP / RFI</Btn>
          )}
        </PageHeader>

        {msg && <Note tone={msg.type === 'success' ? 'green' : 'red'} title={msg.text} />}

        {setupNeeded && (
          <Note tone="amber" title="One setup step left">
            Run <code className="font-mono px-1 rounded" style={{ background: '#fde68a' }}>scripts/create-esg-registers.sql</code> in
            the Supabase SQL Editor, then reload this page.
          </Note>
        )}

        {!openRegister && <Tabs tabs={TABS} active={tab} onChange={setTab} />}

        {loading && <div className="text-center py-16" style={{ color: C.muted }}>Loading…</div>}

        {/* ══════ ONE ESAP ══════ */}
        {!loading && openRegister && (
          <div className="space-y-5">
            <button onClick={() => setOpenRegister(null)} className="text-[13px] font-semibold text-[#152238] hover:underline">
              ← Back to all ESAPs
            </button>

            <Card>
              <div className="px-6 py-5 flex flex-wrap items-center justify-between gap-3" style={{ background: C.navy }}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <TypeChip type={openRegister.type} />
                    <span className="text-white font-semibold text-[17px] tracking-[-0.01em]">{openRegister.name}</span>
                  </div>
                  <p className="text-[12px] mt-1 text-white/60">
                    {openRegister.project_name}{openRegister.sub_section_name ? ` — ${openRegister.sub_section_name}` : ''}
                    {openRegister.source ? ` · issued by ${openRegister.source}` : ''}
                    {openRegister.issued_date ? ` · ${fmtDate(openRegister.issued_date)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="mr-1 text-right">
                    <span className="text-[26px] font-semibold leading-none tracking-[-0.02em] text-white tabular-nums">{openRegister.pct}%</span>
                    <p className="text-[11px] text-white/60 tabular-nums">{openRegister.complete}/{openRegister.total} closed</p>
                  </div>
                  <Btn tone="sand" onClick={() => setHistoryModal(openRegister)} icon={ICON.clock}>History</Btn>
                  {canEdit && !openRegister.archived && (
                    <>
                      <Btn tone="sand" onClick={() => setBulkModal(openRegister)}>Paste items</Btn>
                      <Btn tone="gold" icon={ICON.plus}
                        onClick={() => setItemModal({ register_id: openRegister.id, project_id: openRegister.project_id, sub_section_id: openRegister.sub_section_id })}>
                        Item
                      </Btn>
                      {/* Only the latest issue can be reissued — otherwise the history forks */}
                      {!supersededBy(openRegister) && (
                        <Btn tone="ghost" onClick={() => setRevisionModal(openRegister)}>New revision</Btn>
                      )}
                      <Btn tone="sand" onClick={() => setRegisterModal(openRegister)}>Edit</Btn>
                    </>
                  )}
                  {canEdit && (
                    <Btn tone="danger" onClick={() => removeRegister(openRegister)}>Delete</Btn>
                  )}
                </div>
              </div>

              {/* One document, several issues — Rev1, Rev2, Rev3 as tabs */}
              {openChain.length > 1 && (
                <div className="px-6 py-2.5 bg-[#faf3e0] border-b border-[#ebdcc0] flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-[#8c826e] uppercase tracking-[0.08em] mr-1">Versions</span>
                  {openChain.map((v, i) => {
                    const on = v.id === openRegister.id;
                    return (
                      <button key={v.id} onClick={() => openVersion(v)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          on ? 'bg-[#152238] text-white shadow-sm'
                             : 'bg-white text-[#1E1C10] border border-[#d9ccb2] shadow-sm hover:bg-[#faf3e0] hover:text-[#152238]'}`}>
                        {v.revision || `Issue ${i + 1}`}
                        <span className={`ml-1.5 font-semibold tabular-nums ${on ? 'text-white/60' : 'text-[#74777C]'}`}>
                          {v.pct}% · {v.total}
                        </span>
                        {!v.archived && (
                          <span className={`ml-1.5 px-1 py-0.5 rounded text-[9px] ${on ? 'bg-white/20' : 'bg-[#eff6ff] text-[#1d4ed8]'}`}>
                            current
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {openRegister.archived && (
                <div className="px-6 py-3 bg-[#fffbeb] border-b border-[#fde68a] flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-[#d97706]">
                    Earlier version{supersededBy(openRegister) ? `, replaced by ${supersededBy(openRegister).revision || supersededBy(openRegister).name}` : ''} — read-only.
                  </span>
                  <span className="text-xs text-[#d97706]">
                    It stays here as the record of what was agreed at the time.
                  </span>
                  {canEdit && (
                    <button onClick={() => toggleLock(openRegister)}
                      className="ml-auto rounded-lg border border-[#d9ccb2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                      Unlock to correct it
                    </button>
                  )}
                </div>
              )}

              {/* Unlocked older version: editable again, and one click to re-freeze.
                  Editing an issue that has already been replaced is a state to be
                  careful in, not a success, so it warns instead of reassuring. */}
              {!openRegister.archived && supersededBy(openRegister) && (
                <div className="px-6 py-3 bg-[#fffbeb] border-b border-[#fde68a] flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-[#d97706]">
                    Unlocked — you are editing an earlier version, replaced by {supersededBy(openRegister).revision || supersededBy(openRegister).name}.
                  </span>
                  {canEdit && (
                    <button onClick={() => toggleLock(openRegister)}
                      className="ml-auto rounded-lg border border-[#d9ccb2] bg-white px-3 py-1.5 text-xs font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
                      Lock it again
                    </button>
                  )}
                </div>
              )}
              <div className="px-6 py-4 border-b" style={{ borderColor: C.line2 }}>
                <Bar pct={openRegister.pct} />
                <div className="flex gap-4 mt-2.5 text-[12px] tabular-nums" style={{ color: C.muted }}>
                  {/* Closing items out is the good outcome; a zero has nothing
                      good in it yet, so it stays neutral. */}
                  <span><b style={{ color: openRegister.complete > 0 ? '#10b981' : C.navy }}>{openRegister.complete}</b> complete</span>
                  <span><b style={{ color: C.navy }}>{openRegister.inProgress}</b> in progress</span>
                  <span><b style={{ color: C.navy }}>{openRegister.notStarted}</b> not started</span>
                  {openRegister.overdue > 0 && (
                    <span className="font-semibold text-[#dc2626]">{openRegister.overdue} overdue</span>
                  )}
                </div>
              </div>

              {/* One document, several sheets — shown as tabs */}
              {parts.length > 1 && (
                <div className="px-6 pt-4 flex gap-1 border-b border-[#ebdcc0] flex-wrap">
                  {[null, ...parts].map(p => {
                    const list = p ? openItems.filter(i => i.part === p) : openItems;
                    const on = (activePart || null) === p;
                    return (
                      <button key={p || 'all'} onClick={() => setActivePart(p)}
                        className={`px-4 py-2 text-[13px] font-semibold rounded-t-lg border-b-2 transition-colors ${
                          on ? 'border-[#152238] text-[#152238]' : 'border-transparent text-[#74777C] hover:text-[#1E1C10]'}`}>
                        {p || 'All'}
                        <span className="ml-1.5 text-xs font-normal text-[#74777C] tabular-nums">{list.length} · {pctOf(list)}%</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Narrow a long list without leaving the document */}
              <div className="px-6 py-3 flex flex-wrap gap-2 items-center border-b" style={{ borderColor: C.line2 }}>
                <input type="text" value={docSearch} onChange={e => setDocSearch(e.target.value)}
                  placeholder="Search in this document…"
                  className={`${cellCls} flex-1 min-w-[200px] max-w-md`} />
                <select value={docStatus} onChange={e => setDocStatus(e.target.value)} className={selectCls}>
                  <option value="">All statuses</option>
                  <option value="open">Still open</option>
                  <option value="late">Overdue</option>
                  {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
                </select>
                {(docSearch || docStatus) && (
                  <Btn tone="danger" onClick={() => { setDocSearch(''); setDocStatus(''); }}>Clear</Btn>
                )}
                <span className="ml-auto text-[12px] tabular-nums" style={{ color: C.muted }}>
                  {shownItems.length === partItems.length
                    ? `${partItems.length} item${partItems.length !== 1 ? 's' : ''}`
                    : `${shownItems.length} of ${partItems.length}`}
                </span>
              </div>

              <ItemTable rows={shownItems} showRegister={false} grouped docType={openRegister.type} ownSubSection={openRegister.sub_section_name} />
            </Card>
          </div>
        )}

        {/* ══════ REGISTERS ══════ */}
        {!loading && !openRegister && tab === 'registers' && (
          <div className="space-y-5">
            {/* Narrow the shelf to one project or section */}
            <Toolbar right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>
              {visibleRegisters.length} document{visibleRegisters.length !== 1 ? 's' : ''}
              {registers.length > visibleRegisters.length &&
                ` · ${registers.length - visibleRegisters.length} earlier version${registers.length - visibleRegisters.length !== 1 ? 's' : ''} inside them`}
            </span>}>
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] mr-1" style={{ color: C.faint }}>Show</span>
              <select value={docFilters.project_id} className={selectCls}
                onChange={e => setDocFilters(f => ({ ...f, project_id: e.target.value, subIds: [] }))}>
                <option value="">All projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <MultiSelectDropdown label="Sections" groups={docSubGroups} selected={docFilters.subIds}
                onChange={v => setDocFilters(f => ({ ...f, subIds: v }))} emptyText="No sections yet." />
              <select value={docFilters.type} className={selectCls}
                onChange={e => setDocFilters(f => ({ ...f, type: e.target.value }))}>
                <option value="">All types</option>
                {[...new Set(registers.map(r => r.type))].map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {docFiltersOn && (
                <Btn tone="danger" onClick={() => setDocFilters({ project_id: '', subIds: [], type: '' })}>Clear</Btn>
              )}
            </Toolbar>

            {visibleRegisters.length === 0 && (
              <Empty
                title={registers.length === 0 ? 'No documents yet.' : 'Nothing matches these filters.'}
                hint={registers.length === 0 && canEdit
                  ? 'Create one with "New ESAP / RFI", then paste in its items and share them out.'
                  : registers.length === 0 ? 'Nothing has been created yet.' : 'Try widening the project or section.'} />
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {visibleRegisters.map(r => {
                const st = typeStyle(r.type);
                return (
                  <button key={r.id} onClick={() => { setOpenRegister(r); setActivePart(null); setDocSearch(''); setDocStatus(''); clearSel(); }}
                    className="group text-left bg-white rounded-xl border shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] hover:shadow-md transition-all overflow-hidden flex"
                    style={{ borderColor: C.line }}>
                    <div className="w-1.5 flex-shrink-0" style={{ background: st.color }} />
                    <div className="flex-1 min-w-0 p-6">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <TypeChip type={r.type} />
                            {r.report_number && <span className="font-mono text-[11px] text-[#74777C]">{r.report_number}</span>}
                            {r.revision && <span className="text-[11px] text-[#74777C]">{r.revision}</span>}
                            {r.phase && <span className="text-[11px] text-[#74777C]">· {r.phase}</span>}
                            {chainOf(r).length > 1 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums"
                                style={{ background: C.sand, color: C.navy, border: `1px solid ${C.line}` }}>
                                {chainOf(r).length} versions
                              </span>
                            )}
                          </div>
                          <p className="text-[17px] font-semibold tracking-[-0.01em] leading-snug group-hover:underline decoration-[#152238]/30"
                            style={{ color: C.navy }}>
                            {r.name}
                          </p>
                          <p className="text-[13px] text-[#74777C] mt-1">
                            {r.project_name}{r.sub_section_name ? ` · ${r.sub_section_name}` : ''}
                            {r.period_start ? ` · ${fmtDate(r.period_start)} – ${fmtDate(r.period_end)}` : ''}
                          </p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums" style={{ color: C.navy }}>
                            {r.pct}<span className="text-lg">%</span>
                          </p>
                          <p className="text-[11px] mt-1 tabular-nums" style={{ color: C.muted }}>{r.complete}/{r.total}</p>
                        </div>
                      </div>

                      <Bar pct={r.pct} className="my-3.5" />

                      {(r.iesc || r.lenders?.length) && (
                        <p className="text-xs text-[#74777C] mb-2.5 truncate">
                          {r.iesc && <>IESC <span className="font-semibold text-[#1E1C10]">{r.iesc}</span></>}
                          {r.iesc && r.lenders?.length ? ' · ' : ''}
                          {r.lenders?.length ? <>Lenders <span className="font-semibold text-[#1E1C10]">
                            {r.lenders.slice(0, 3).join(', ')}{r.lenders.length > 3 ? ` +${r.lenders.length - 3}` : ''}</span></> : ''}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-1">
                        <span className="text-xs">
                          {r.overdue > 0
                            ? <span className="text-[#dc2626] font-semibold tabular-nums">{r.overdue} overdue</span>
                            : <span className="text-[#74777C]">on track</span>}
                          {r.due_date && <span className="text-[#74777C] ml-2 tabular-nums">due {fmtDate(r.due_date)}</span>}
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
          <div className="space-y-5">
            <Toolbar right={canEdit
              ? <Btn tone="primary" onClick={() => setItemModal({})} icon={ICON.plus}>Item</Btn>
              : undefined}>
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] mr-1" style={{ color: C.faint }}>Filters</span>
              <select value={filters.project_id} className={selectCls}
                onChange={e => setFilters(f => ({ ...f, project_id: e.target.value, subIds: [] }))}>
                <option value="">All Projects</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <MultiSelectDropdown label="Sub-sections" groups={subGroups} selected={filters.subIds}
                onChange={v => setFilters(f => ({ ...f, subIds: v }))} emptyText="No sub-sections yet." />
              <select value={filters.assigned_to} className={selectCls}
                onChange={e => setFilters(f => ({ ...f, assigned_to: e.target.value }))}>
                <option value="">Anyone Responsible</option>
                {workload.filter(w => w.name !== '(unassigned)').map(w => <option key={w.name} value={w.name}>{w.name}</option>)}
              </select>
              <select value={filters.status} className={selectCls}
                onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
                <option value="">Any Status</option>
                {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </select>
              <select value={filters.due} className={selectCls}
                onChange={e => setFilters(f => ({ ...f, due: e.target.value }))}>
                <option value="">Any Deadline</option>
                <option value="overdue">Overdue</option>
                <option value="soon">Due in 30 days</option>
              </select>
              <input type="text" value={search} placeholder="Search items…" onChange={e => setSearch(e.target.value)}
                className={`${cellCls} flex-1 min-w-[160px]`} />
              {hasFilters && (
                <Btn tone="danger" onClick={() => { setFilters({ project_id: '', subIds: [], status: '', assigned_to: '', due: '' }); setSearch(''); }}>
                  Clear
                </Btn>
              )}
            </Toolbar>
            <Card>
              <CardHead title={`${items.length} item${items.length !== 1 ? 's' : ''} across every document`}
                right={totals.overdue > 0
                  ? <Pill tone="red">{totals.overdue} overdue</Pill>
                  /* Nothing overdue is only good news once there are items that could be late */
                  : <Pill tone={totals.total > 0 ? 'green' : 'navy'}>nothing overdue</Pill>} />
              <ItemTable rows={items} showRegister />
            </Card>
          </div>
        )}

        {/* ══════ BY PERSON ══════ */}
        {!loading && !openRegister && tab === 'people' && (
          <Card>
            <CardHead title="Who is carrying what"
              right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>
                {workload.filter(w => w.name !== '(unassigned)').length} people
              </span>} />
            {workload.length === 0 ? (
              <p className="px-5 py-10 text-center text-[13px]" style={{ color: C.muted }}>Nothing assigned yet.</p>
            ) : (
              <table className="min-w-full text-[13px]">
                <thead>
                  <tr className="text-left">
                    {['Person', 'Open', 'Overdue', 'Complete', 'Total', ''].map((h, n) => (
                      <Th key={n}>{h}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: C.line2 }}>
                  {workload.map(w => (
                    <tr key={w.name} className="transition-colors hover:bg-[#efe8d5]">
                      <td className="px-4 py-3 text-[13px] font-semibold" style={{ color: C.ink }}>
                        {w.name === '(unassigned)'
                          ? <span className="italic" style={{ color: C.muted }}>Unassigned</span>
                          : w.name}
                      </td>
                      <td className="px-4 py-3 text-[13px] font-semibold tabular-nums" style={{ color: C.navy }}>{w.open}</td>
                      <td className="px-4 py-3 text-[13px] font-semibold tabular-nums" style={{ color: w.overdue ? '#dc2626' : C.faint }}>{w.overdue}</td>
                      {/* Green has to be earned: nobody with nothing closed out gets it */}
                      <td className="px-4 py-3 text-[13px] font-semibold tabular-nums"
                        style={{ color: w.complete ? '#10b981' : C.faint }}>{w.complete}</td>
                      <td className="px-4 py-3 text-[13px] tabular-nums" style={{ color: C.muted }}>{w.total}</td>
                      <td className="px-4 py-3">
                        <Btn tone="sand"
                          onClick={() => { setFilters(f => ({ ...f, assigned_to: w.name === '(unassigned)' ? '' : w.name })); setTab('items'); }}>
                          See items
                        </Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        )}

        {/* ══════ DASHBOARD ══════ */}
        {!loading && !openRegister && tab === 'dashboard' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
              <Stat label="Total Items" value={totals.total} tone="navy" icon={ICON.doc}
                sub={`Across ${registers.length} ESAP / RFI`} />
              {/* A completion figure is measured against the target, so the number
                  picks the colour instead of it being green whatever it says. With
                  no items loaded there is nothing to measure: the tile is a dash in
                  neutral navy rather than a 0% scored as amber against the target. */}
              <Stat label="Complete" value={totals.total ? `${overallPct}%` : null} icon={ICON.check}
                tone={!totals.total ? 'navy' : overallPct >= BAR_TARGET ? 'green' : 'amber'}
                sub={`${totals.complete} of ${totals.total} closed out`} />
              {/* A clock for the deadline that was missed, not a shield: a shield
                  reads as protection on the one tile that is a breach. */}
              <Stat label="Overdue" value={totals.overdue} tone="red" icon={ICON.clock}
                sub="Past their agreed deadline" />
              <Stat label="Due in 30 Days" value={dueSoon} tone="amber" icon={ICON.speaker}
                sub="Coming up, not yet late" />
            </div>

            {projects.map(p => {
              const regs = registers.filter(r => r.project_id === p.id);
              if (!regs.length) return null;
              const t = regs.reduce((a, r) => ({ total: a.total + r.total, complete: a.complete + r.complete, overdue: a.overdue + r.overdue }),
                { total: 0, complete: 0, overdue: 0 });
              const pct = t.total ? Math.round((t.complete / t.total) * 100) : 0;
              return (
                <Card key={p.id}>
                  <CardHead plain title={p.name} right={
                    <div className="flex items-center gap-2">
                      {t.overdue > 0 && <Pill tone="red">{t.overdue} overdue</Pill>}
                      <span className="text-[12px] tabular-nums" style={{ color: C.muted }}>{t.complete}/{t.total}</span>
                      <span className="text-[15px] font-semibold tabular-nums" style={{ color: C.navy }}>{pct}%</span>
                    </div>
                  } />
                  <div className="px-6 py-5">
                    <Bar pct={pct} className="mb-3.5" />
                    <div className="flex flex-wrap gap-2">
                      {regs.map(r => (
                        <button key={r.id} onClick={() => setOpenRegister(r)}
                          className="px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors hover:bg-[#e5dcbf]"
                          style={{ background: C.sand, color: C.ink, border: `1px solid ${C.line}` }}>
                          {r.name} <span className="tabular-nums" style={{ color: C.muted }}>{r.pct}%</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* ══════ MANAGE ══════ */}
        {!loading && !openRegister && tab === 'manage' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {[
              { kind: 'lender', title: 'Lenders', hint: 'Who is financing. A document usually names several.',
                rows: parties.filter(p => p.kind === 'lender'), field: 'lender' },
              { kind: 'iesc', title: 'IESCs', hint: "The independent E&S consultants who review on the lenders' behalf.",
                rows: parties.filter(p => p.kind === 'iesc'), field: 'iesc' },
            ].map(g => (
              <Card key={g.kind}>
                <CardHead title={g.title} right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>{g.rows.length}</span>} />
                <div className="p-6">
                  <p className="text-[12px] mb-3" style={{ color: C.muted }}>{g.hint}</p>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {g.rows.length === 0 && <span className="text-[12px] italic" style={{ color: C.faint }}>None yet.</span>}
                    {g.rows.map(p => (
                      <span key={p.id} className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-[12px] font-semibold"
                        style={{ background: C.sand, color: C.ink, border: `1px solid ${C.line}` }}>
                        {p.name}
                        {canEdit && <button onClick={() => removeParty(p)} className="hover:text-[#dc2626]" style={{ color: C.faint }}>×</button>}
                      </span>
                    ))}
                  </div>
                  {canEdit && (
                    <div className="flex gap-2">
                      <input value={newParty[g.field]} onChange={e => setNewParty(s => ({ ...s, [g.field]: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') { addParty(g.kind, newParty[g.field]); setNewParty(s => ({ ...s, [g.field]: '' })); } }}
                        placeholder={g.kind === 'lender' ? 'e.g. EBID' : 'e.g. Earth Active'}
                        className={`${cellCls} flex-1`} />
                      <Btn onClick={() => { addParty(g.kind, newParty[g.field]); setNewParty(s => ({ ...s, [g.field]: '' })); }}
                        icon={ICON.plus}>Add</Btn>
                    </div>
                  )}
                </div>
              </Card>
            ))}

            <Card>
              <CardHead title="Document types" right={<span className="text-[12px] tabular-nums" style={{ color: C.muted }}>{types.length}</span>} />
              <div className="p-6">
                <p className="text-[12px] mb-3" style={{ color: C.muted }}>ESAP, ESDD RFI, SMR and anything else you receive.</p>
                <div className="flex flex-wrap gap-2 mb-3">
                  {types.map(t => (
                    TYPE_STYLE[t.name]
                      ? <TypeChip key={t.id} type={t.name} />
                      : <span key={t.id} className="px-2.5 py-1 rounded-lg text-[12px] font-semibold"
                          style={{ background: C.sand, color: C.navy, border: `1px solid ${C.line}` }}>{t.name}</span>
                  ))}
                </div>
                {isAdmin && (
                  <div className="flex gap-2">
                    <input value={newParty.type} onChange={e => setNewParty(s => ({ ...s, type: e.target.value }))}
                      onKeyDown={e => { if (e.key === 'Enter') { addType(newParty.type); setNewParty(s => ({ ...s, type: '' })); } }}
                      placeholder="e.g. Lender covenant"
                      className={`${cellCls} flex-1`} />
                    <Btn onClick={() => { addType(newParty.type); setNewParty(s => ({ ...s, type: '' })); }} icon={ICON.plus}>Add</Btn>
                  </div>
                )}
                <p className="mt-4 text-[12px]" style={{ color: C.muted }}>
                  Projects and sub-sections live in <strong>Settings</strong> — they are shared with grievances and construction.
                </p>
              </div>
            </Card>
          </div>
        )}

      {/* Set an owner, a date or a status across everything ticked */}
      {canEdit && selected.size > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 text-white shadow-[0_-20px_40px_-12px_rgba(16,24,40,0.25)]" style={{ background: C.navy }}>
          <div className="px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center gap-2.5">
            <span className="text-[13px] font-semibold whitespace-nowrap tabular-nums">{selected.size} selected</span>
            <input type="text" list="esg-people" value={bulk.assigned_to} placeholder="Assign to..."
              onChange={e => setBulk(b => ({ ...b, assigned_to: e.target.value }))}
              className="px-3 py-1.5 text-[13px] rounded-lg min-w-[190px]"
              style={{ background: C.sand, color: C.ink }} />
            <input type="date" value={bulk.deadline}
              onChange={e => setBulk(b => ({ ...b, deadline: e.target.value }))}
              className="px-3 py-1.5 text-[13px] rounded-lg" style={{ background: C.sand, color: C.ink }} />
            <select value={bulk.status} onChange={e => setBulk(b => ({ ...b, status: e.target.value }))}
              className="px-3 py-1.5 text-[13px] rounded-lg" style={{ background: C.sand, color: C.ink }}>
              <option value="">Leave status</option>
              {STATUS_ORDER.map(s => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
            </select>
            <Btn tone="gold" onClick={applyBulk} disabled={bulkBusy}>
              {bulkBusy ? 'Applying…' : 'Apply to all selected'}
            </Btn>
            <button onClick={clearSel} className="px-3 py-1.5 text-[13px] font-medium text-white/70 hover:text-white">
              Cancel
            </button>
            <span className="ml-auto text-[12px] hidden sm:block text-white/60">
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
    </Page>
  );
}
