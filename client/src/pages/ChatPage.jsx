import { useState, useEffect, useRef, useCallback } from 'react';
import api from '../api';

function fmtMsgTime(iso) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
function dayLabel(iso) {
  const d = new Date(iso), today = new Date();
  const y = new Date(today); y.setDate(y.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
}
function initials(name) { return (name || '?').replace(/@.*/, '').slice(0, 2).toUpperCase(); }
// Deterministic avatar colour per username
function avatarColor(name) {
  const colors = ['#152238', '#2a9d8f', '#e63946', '#8338ec', '#f4a261', '#3a86ff', '#06d6a0', '#d62828'];
  let h = 0; for (let i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return colors[h % colors.length];
}

export default function ChatPage({ user }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const bodyRef = useRef(null);
  const atBottomRef = useRef(true);

  const fetchMsgs = useCallback(() => api.get('/chat')
    .then(r => { setMessages(r.data); setUnavailable(false); setLoaded(true); })
    .catch(err => { setLoaded(true); if (err.response?.status === 500) setUnavailable(true); }), []);

  useEffect(() => {
    fetchMsgs();
    const t = setInterval(fetchMsgs, 4000);
    return () => clearInterval(t);
  }, [fetchMsgs]);

  // Mark seen + autoscroll when messages change (only if user is at the bottom)
  useEffect(() => {
    const newest = messages.length ? new Date(messages[messages.length - 1].created_at).getTime() : 0;
    localStorage.setItem('chatLastSeen', String(newest));
    if (atBottomRef.current && bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages]);

  function onScroll() {
    const el = bodyRef.current; if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      await api.post('/chat', { body });
      setText('');
      atBottomRef.current = true;
      await fetchMsgs();
    } catch {}
    setSending(false);
  }

  // Group consecutive messages by day for date separators
  let lastDay = null;

  return (
    <div className="h-[calc(100vh-64px)] bg-[#faf3e0] flex flex-col">
      <div className="max-w-3xl w-full mx-auto flex-1 flex flex-col min-h-0 px-4 py-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-4 flex-shrink-0">
          <div>
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#1E1C10]">Team Chat</h1>
            <p className="text-[13px] text-[#74777C]">Shared conversation — everyone on the platform</p>
          </div>
          <span className="text-[12px] text-[#8c826e] tabular-nums">{messages.length} message{messages.length !== 1 ? 's' : ''}</span>
        </div>

        {/* Messages */}
        <div ref={bodyRef} onScroll={onScroll}
          className="flex-1 min-h-0 overflow-y-auto rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] px-5 py-5 space-y-1">
          {!loaded ? (
            <div className="h-full flex items-center justify-center text-[13px] text-[#8c826e]">Loading…</div>
          ) : unavailable ? (
            <div className="h-full flex items-center justify-center text-center text-[13px] text-[#d97706] px-6">
              Chat isn’t set up yet — the <code className="mx-1 rounded bg-[#faf3e0] px-1.5 py-0.5 font-mono text-[12px] text-[#1E1C10] ring-1 ring-inset ring-[#ebdcc0]">messages</code> table needs to be created in Supabase.
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-[13px] text-[#8c826e] gap-1">
              <span className="text-3xl">💬</span> No messages yet. Say hello!
            </div>
          ) : messages.map(m => {
            const mine = m.username === user?.username;
            const day = dayLabel(m.created_at);
            const showDay = day !== lastDay; lastDay = day;
            return (
              <div key={m.id}>
                {showDay && (
                  <div className="flex justify-center my-3">
                    <span className="text-[11px] font-medium text-[#74777C] bg-[#faf3e0] ring-1 ring-inset ring-[#ebdcc0] px-3 py-1 rounded-full tabular-nums">{day}</span>
                  </div>
                )}
                <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  {!mine && (
                    <span className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0"
                      style={{ background: avatarColor(m.username) }}>{initials(m.username)}</span>
                  )}
                  <div className={`max-w-[75%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                    {!mine && <span className="text-[11px] font-medium text-[#74777C] mb-1 px-1">{m.username.replace(/@.*/, '')}</span>}
                    <div className={`px-3.5 py-2 rounded-xl text-[13px] ${mine ? 'bg-[#152238] text-white rounded-br-sm' : 'bg-[#faf3e0] border border-[#ebdcc0] text-[#1E1C10] rounded-bl-sm'}`}>
                      <span className="whitespace-pre-wrap break-words">{m.body}</span>
                    </div>
                    <span className="text-[10px] text-[#8c826e] mt-1 px-1 tabular-nums">{fmtMsgTime(m.created_at)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Composer */}
        {!unavailable && (
          <div className="mt-4 flex items-end gap-2.5 flex-shrink-0">
            <textarea value={text} onChange={e => setText(e.target.value)} rows={1}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Type a message…  (Enter to send, Shift+Enter for a new line)"
              className="flex-1 resize-none rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-3 text-[13px] text-[#1E1C10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 max-h-32" />
            <button onClick={send} disabled={sending || !text.trim()}
              className="rounded-lg bg-[#152238] px-4 py-3 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-40">
              Send
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
