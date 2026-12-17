import { useState, useEffect, useCallback } from 'react';
import api from '../api';

function fmt(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' +
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// Mirrors READ_ONLY in server/auth.js.
const READ_ONLY_ROLES = new Set(['auditor', 'esg_global', 'viewer']);

// Reusable comment thread for a map feature (extraction site / road).
export default function FeatureComments({ featureId, user, compact }) {
  const [comments, setComments] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(() => {
    api.get(`/map/${featureId}/comments`)
      .then(r => { setComments(r.data); setLoaded(true); })
      .catch(() => setLoaded(true));
  }, [featureId]);
  useEffect(() => { load(); }, [load]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try { await api.post(`/map/${featureId}/comments`, { body }); setText(''); load(); }
    catch {}
    setSending(false);
  }

  return (
    <div>
      <div className={`space-y-2.5 ${compact ? 'max-h-40' : 'max-h-72'} overflow-y-auto pr-1`}>
        {!loaded ? (
          <p className="text-[12px] text-[#8c826e]">Loading…</p>
        ) : comments.length === 0 ? (
          <p className="text-[12px] text-[#8c826e] italic">No comments yet.</p>
        ) : comments.map(c => {
          const mine = c.username === user?.username;
          return (
            <div key={c.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
              <div className={`max-w-[85%] px-3 py-2 rounded-xl text-[13px] ${mine ? 'bg-[#152238] text-white' : 'bg-[#faf3e0] text-[#1E1C10] ring-1 ring-inset ring-[#ebdcc0]'}`}>
                {!mine && <span className="block text-[11px] font-semibold text-[#74777C] mb-0.5">{c.username.replace(/@.*/, '')}</span>}
                <span className="whitespace-pre-wrap break-words">{c.body}</span>
              </div>
              <span className="text-[11px] text-[#8c826e] mt-1 tabular-nums">{fmt(c.created_at)}</span>
            </div>
          );
        })}
      </div>
      {/* Read-only roles may read the thread but not post; the API refuses them too. */}
      {!READ_ONLY_ROLES.has(user?.role) && <div className="flex items-end gap-2 mt-3">
        <textarea value={text} onChange={e => setText(e.target.value)} rows={1}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Add a comment…"
          className="flex-1 resize-none rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 max-h-20" />
        <button onClick={send} disabled={sending || !text.trim()}
          className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-40">
          Send
        </button>
      </div>}
    </div>
  );
}
