import { useState } from 'react';
import api from '../api';
import ProjectRegistry from '../components/ProjectRegistry';
import { TwoStepSettings } from '../components/TwoStep';

export default function Settings({ user }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState(null); // {type, text}
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setMsg(null);
    if (next !== confirm) { setMsg({ type: 'error', text: 'New passwords do not match.' }); return; }
    if (next.length < 10) { setMsg({ type: 'error', text: 'New password must be at least 10 characters.' }); return; }
    setSaving(true);
    try {
      // The change signs out every earlier session, this one included; the
      // server sets a fresh session cookie so this browser stays signed in.
      await api.post('/users/change-password', { current_password: cur, new_password: next });
      setMsg({ type: 'success', text: 'Password updated successfully.' });
      setCur(''); setNext(''); setConfirm('');
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || 'Could not update password.' });
    }
    setSaving(false);
  }

  const ROLE_LABELS = { admin: 'Administrator', submitter: 'Grievance Submitter', auditor: 'Auditor (Lender)', construction: 'Construction Progress', esg_officer: 'ESG Officer', esg_global: 'ESG Global', consultant: 'Consultant' };
  const roleLabel = ROLE_LABELS[user?.role] || 'Viewer';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#1E1C10] mb-1">Settings</h1>
      <p className="text-[13px] text-[#74777C] mb-6">Manage your account.</p>

      {/* Account card */}
      <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6 mb-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-4">Account</p>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#FFD700] to-[#e6b800] flex items-center justify-center shadow-sm">
            <span className="text-[#152238] font-black">{user?.username?.slice(0,2).toUpperCase()}</span>
          </div>
          <div>
            <p className="text-[15px] font-semibold text-[#1E1C10] break-all">{user?.username}</p>
            <p className="text-[13px] text-[#74777C]">{roleLabel}</p>
          </div>
        </div>
      </div>

      {/* Change password */}
      <div className="rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] p-6">
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e] mb-4">Change Password</p>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Current Password</label>
            <input type="password" value={cur} onChange={e => setCur(e.target.value)} required
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">New Password</label>
            <input type="password" value={next} onChange={e => setNext(e.target.value)} required minLength={10}
              placeholder="At least 10 characters"
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-[0.08em] mb-1.5 text-[#8c826e]">Confirm New Password</label>
            <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} required
              className="w-full rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2.5 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10" />
          </div>
          {msg && (
            <p className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-[13px] font-medium ${msg.type === 'success' ? 'bg-[#ecfdf5] text-[#10b981] border-[#a7f3d0]' : 'bg-[#fee2e2] text-[#dc2626] border-[#fecaca]'}`}><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${msg.type === 'success' ? 'bg-[#10b981]' : 'bg-[#ef4444]'}`} />{msg.text}</p>
          )}
          <button type="submit" disabled={saving}
            className="rounded-lg bg-[#152238] px-3.5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-50">
            {saving ? 'Saving…' : 'Update Password'}
          </button>
        </form>
      </div>

      <TwoStepSettings />

      {user?.role === 'admin' && (
        <div className="mt-5">
          <ProjectRegistry user={user} />
        </div>
      )}
    </div>
  );
}
