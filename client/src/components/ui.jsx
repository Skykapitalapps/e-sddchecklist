/**
 * The shared look of the app. Every page builds from these so headings,
 * cards, toolbars and tabs stay identical instead of each screen inventing
 * its own spacing and borders.
 *
 * White cards on a near-white page, outlined in a cool grey line, with navy
 * as ink and primary. Colour is kept for status alone: red, amber, green and
 * blue ramps. Changing a value here changes it everywhere.
 */

// ── Tokens ──────────────────────────────────────────────────────────────────
export const C = {
  page:   '#fff9ec',   // page ivoire
  sand:   '#faf3e0',   // inset surface / table header
  sand2:  '#efe8d5',   // hover on an inset surface, progress track
  white:  '#ffffff',
  navy:   '#152238',   // ink and primary
  navyLt: '#1d2e49',   // primary hover
  line:   '#ebdcc0',   // card outline
  line2:  '#e5dcbf',   // inner divider
  ctrl:   '#d9ccb2',   // control border
  muted:  '#74777c',   // secondary text
  ink:    '#1e1c10',   // heading and body ink
  faint:  '#8c826e',   // footnotes
  subtle: '#efe8d5',   // row hover / inset panel
  head:   '#faf3e0',   // table header
};

// Card frame, so every panel in the app carries one border, radius and shadow.
const CARD = 'bg-white rounded-xl border border-[#ebdcc0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]';
export const NAVY = C.navy;

// Status colours, used for stripes, dots and figures alike.
export const TONE = {
  navy:  { accent: C.navy,   value: C.navy,   bg: C.sand,     border: C.line    },
  red:   { accent: '#ef4444', value: '#dc2626', bg: '#fee2e2', border: '#fecaca' },
  amber: { accent: '#f59e0b', value: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  green: { accent: '#10b981', value: '#10b981', bg: '#ecfdf5', border: '#a7f3d0' },
  blue:  { accent: '#2563eb', value: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
};

// ── Icons ───────────────────────────────────────────────────────────────────
// 24x24 stroke outlines, so a card or a row can carry a glyph without pulling
// in an icon font.
export const ICON = {
  // Le filtre, la periode et la croix qui retire un critere: la barre du haut
  // du tableau de bord les porte, et un entonnoir se lit plus vite que le mot
  // "Showing".
  funnel:    'M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z',
  calendar:  'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  x:         'M6 18L18 6M6 6l12 12',
  briefcase: 'M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  beaker:    'M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z',
  cash:      'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  home:      'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  shield:    'M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z',
  book:      'M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253',
  bolt:      'M13 10V3L4 14h7v7l9-11h-7z',
  cube:      'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7',
  bank:      'M8 14v3m4-3v3m4-3v3M3 21h18M3 10h18M3 7l9-4 9 4M4 10h16v11H4V10z',
  lock:      'M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z',
  heart:     'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
  office:    'M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4',
  check:     'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z',
  speaker:   'M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z',
  info:      'M12 16v-4m0-4h.01',
  clock:     'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
  users:     'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
  doc:       'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  chart:     'M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  map:       'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7',
  download:  'M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  plus:      'M12 4v16m8-8H4',
};

export function Glyph({ d, className = '', style, stroke = 1.75 }) {
  return (
    <svg className={className} style={style} fill="none" stroke="currentColor" strokeWidth={stroke} viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

// ── Layout ──────────────────────────────────────────────────────────────────
// Every screen runs the full width of the window, with one set of gutters.
// These are dashboards: the figures, tables and charts should use the monitor
// they are opened on rather than sit in a column with empty space either side.
// `wide` is kept so existing callers do not have to change; it no longer
// narrows anything.
export function Page({ children, wide = false }) {
  return (
    <div className="min-h-screen" style={{ background: C.page }}>
      <div className="px-4 sm:px-6 lg:px-8 py-7 space-y-5">
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className={`${CARD} px-6 py-5 flex flex-wrap items-center justify-between gap-4`}>
      <div className="min-w-0">
        <h1 className="font-semibold text-[22px] leading-tight tracking-[-0.02em]" style={{ color: C.ink }}>{title}</h1>
        {subtitle && <p className="text-[13px] mt-1" style={{ color: C.muted }}>{subtitle}</p>}
      </div>
      {children && <div className="flex gap-2.5 flex-wrap items-center">{children}</div>}
    </div>
  );
}

export function Card({ children, className = '', pad = false }) {
  return (
    <div className={`${CARD} overflow-hidden ${pad ? 'p-6' : ''} ${className}`}>
      {children}
    </div>
  );
}

// `plain` for a head whose title is a name -- a parameter, a project, a
// document. Small-caps is for labels; a name in capitals just shouts.
export function CardHead({ title, right, className = '', plain = false }) {
  return (
    <div className={`px-6 py-4 border-b flex items-center justify-between gap-3 ${className}`}
      style={{ borderColor: C.line }}>
      {plain
        ? <p className="text-[15px] font-semibold truncate tracking-[-0.01em]" style={{ color: C.ink }}>{title}</p>
        : <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.muted }}>{title}</p>}
      {right}
    </div>
  );
}

// ── Figures ─────────────────────────────────────────────────────────────────
export function Stat({ label, value, sub, tone = 'navy', icon, hint, onClick, active }) {
  // A colour is a judgement, so a figure with nothing behind it gets none.
  // Whatever tone the caller asked for, an absent value falls back to the
  // neutral navy and renders as a dash: a reassuring green on a number nobody
  // has measured reads as good news where there is only silence.
  const measured = value !== null && value !== undefined;
  const t = (measured ? TONE[tone] : TONE.navy) || TONE.navy;
  return (
    <button onClick={onClick} disabled={!onClick}
      className={`text-left bg-white rounded-xl border p-5 w-full relative overflow-hidden transition-all shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)] ${
        onClick ? 'hover:shadow-md cursor-pointer' : 'cursor-default'}`}
      style={{ borderColor: active ? t.accent : C.line, boxShadow: active ? `0 0 0 3px ${t.accent}1f` : undefined }}>
      <div className="h-0.5 absolute top-0 inset-x-0" style={{ background: t.accent }} />
      <div className="flex items-center justify-between mb-2.5" style={{ color: C.faint }}>
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-medium uppercase tracking-[0.08em] truncate">{label}</span>
          {hint && (
            <span title={hint} className="shrink-0 cursor-help">
              <svg className="w-3.5 h-3.5 text-[#8c826e]" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="16" y2="12" /><line x1="12" x2="12.01" y1="8" y2="8" />
              </svg>
            </span>
          )}
        </div>
        {icon && (
          <div className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
            style={{ background: t.bg, borderColor: t.border, color: t.value }}>
            <Glyph d={icon} className="w-4 h-4" />
          </div>
        )}
      </div>
      <div className="my-1">
        <span className="text-[26px] font-semibold tracking-[-0.02em] leading-none tabular-nums" style={{ color: t.value }}>
          {value ?? '—'}
        </span>
      </div>
      {sub && (
        <div className="flex items-center gap-1.5 text-[12px] mt-2 tabular-nums" style={{ color: C.muted }}>
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: t.accent }} />
          <span className="truncate">{sub}</span>
        </div>
      )}
    </button>
  );
}

// ── Controls ────────────────────────────────────────────────────────────────
export function Toolbar({ children, right }) {
  return (
    <div className={`${CARD} px-5 py-3 flex flex-wrap gap-2.5 items-center`}>
      {children}
      {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="inline-flex items-center border p-1 rounded-lg flex-wrap gap-1"
      style={{ borderColor: C.line, background: C.sand }}>
      {tabs.map(t => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`px-3.5 py-1.5 rounded-md text-[13px] transition-colors flex items-center gap-1.5 ${
            active === t.key ? 'bg-white font-semibold shadow-sm' : 'font-medium hover:bg-white/70'}`}
          style={active === t.key ? { color: C.navy } : { color: C.muted }}>
          {t.dot && <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.dot }} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="flex border rounded-lg overflow-hidden p-1 gap-1" style={{ borderColor: C.ctrl, background: C.sand }}>
      {options.map(([v, label]) => (
        <button key={String(v)} onClick={() => onChange(v)}
          className={`px-3 py-1.5 text-[13px] rounded-md transition-colors ${
            value === v ? 'bg-white font-semibold shadow-sm' : 'font-medium hover:bg-white/70'}`}
          style={value === v ? { color: C.navy } : { color: C.muted }}>
          {label}
        </button>
      ))}
    </div>
  );
}

// White controls on a grey control border, so a field reads as a field without
// tinting the surface it sits on.
export const selectCls = 'rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1e1c10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';
export const inputCls  = 'rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] text-[#1e1c10] shadow-sm placeholder:text-[#8c826e] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';

// A banner: a result, a warning, or a note explaining what a screen is doing.
// One treatment everywhere instead of each page picking its own greens.
export function Note({ tone = 'blue', title, children, right }) {
  const t = TONE[tone] || TONE.blue;
  return (
    <div className="rounded-xl border px-4 py-3.5 flex flex-wrap items-center gap-x-3 gap-y-1.5"
      style={{ background: t.bg, borderColor: t.border }}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: t.accent }} />
      {title && <span className="text-[13px] font-semibold" style={{ color: t.value }}>{title}</span>}
      {children && <span className="text-[13px]" style={{ color: C.ink }}>{children}</span>}
      {right && <span className="ml-auto">{right}</span>}
    </div>
  );
}

export function Empty({ title, hint }) {
  return (
    <div className={`${CARD} p-12 text-center`}>
      <p className="text-[15px] font-semibold" style={{ color: C.ink }}>{title}</p>
      {hint && <p className="text-[13px] mt-1.5" style={{ color: C.muted }}>{hint}</p>}
    </div>
  );
}

// A bar is a performance figure measured against a target, so it has two
// honest answers: it has reached the mark, or it is still short of it. Blue in
// the middle said nothing at all, and red at the bottom said breach -- a
// register that is merely unfinished is work outstanding, not a failure, and
// the items that really are late carry their own red badge beside the bar.
// A bar with no number behind it stays neutral rather than scoring itself.
// Le seuil au-dessus duquel une barre de progression se lit comme atteinte.
// Exporte parce que la checklist juge son pourcentage global contre le meme
// chiffre : deux constantes de 80 finissaient par diverger en silence.
export const BAR_TARGET = 80;

export function Bar({ pct, className = '' }) {
  const measured = Number.isFinite(pct);
  const n = measured ? Math.max(0, Math.min(100, pct)) : 0;
  const colour = !measured ? TONE.navy.accent
    : n >= BAR_TARGET ? TONE.green.accent
    : TONE.amber.accent;
  return (
    <div className={`h-1.5 rounded-full overflow-hidden ${className}`} style={{ background: C.sand2 }}>
      <div className="h-full rounded-full transition-all" style={{ width: `${n}%`, background: colour }} />
    </div>
  );
}

export function Btn({ children, onClick, tone = 'ghost', disabled, type = 'button', className = '', icon }) {
  const tones = {
    // primary is the navy call to action; gold is the brand accent, kept as it
    // was; ghost and sand are the white secondary; danger outlines in red.
    primary:     'bg-[#152238] text-white border-[#152238] hover:bg-[#1d2e49] hover:border-[#1d2e49]',
    gold:        'bg-[#FFD700] text-[#152238] border-[#e6c200] hover:bg-[#e6b800] hover:border-[#d4a900]',
    ghost:       'bg-white text-[#1e1c10] border-[#d9ccb2] hover:bg-[#faf3e0]',
    sand:        'bg-white text-[#1e1c10] border-[#d9ccb2] hover:bg-[#faf3e0]',
    danger:      'bg-white text-[#dc2626] border-[#fecaca] hover:bg-[#fee2e2]',
    destructive: 'bg-[#dc2626] text-white border-[#dc2626] hover:bg-[#912018] hover:border-[#912018]',
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`px-3.5 py-2 text-[13px] font-semibold rounded-lg border shadow-sm transition disabled:opacity-50 flex items-center gap-1.5 ${tones[tone] || tones.ghost} ${className}`}>
      {icon && <Glyph d={icon} className="w-3.5 h-3.5" stroke={2} />}
      {children}
    </button>
  );
}

// A pill for a status or a category.
// onClear, facultatif: la pastille porte alors une croix qui retire CE
// critere-la. Sans elle, rien ne change pour les dizaines de pastilles
// existantes -- c est pourquoi la propriete est optionnelle plutot qu un
// nouveau composant a cote, qui aurait diverge au premier changement de style.
//
// Un <span> et non un <button> autour du tout: une pastille peut se retrouver
// dans un bouton ou un lien, et un bouton dans un bouton n est pas du HTML
// valide. Seule la croix est cliquable.
export function Pill({ children, tone = 'navy', className = '', onClear = null, clearLabel = '' }) {
  const t = TONE[tone] || TONE.navy;
  return (
    <span className={`inline-flex items-center gap-1.5 ${onClear ? 'pl-2.5 pr-1' : 'px-2.5'} py-1 rounded-full text-[11.5px] font-medium ${className}`}
      style={{ background: t.bg, color: t.value, boxShadow: `inset 0 0 0 1px ${t.border}` }}>
      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: t.accent }} />
      {children}
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel || 'Clear this filter'}
          title={clearLabel || 'Clear this filter'}
          className="ml-0.5 -mr-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full opacity-55 transition-opacity hover:opacity-100 focus:opacity-100 focus:outline-none focus-visible:ring-2"
          style={{ color: t.value }}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"
            strokeLinecap="round" strokeLinejoin="round" className="h-2.5 w-2.5">
            <path d={ICON.x} />
          </svg>
        </button>
      )}
    </span>
  );
}

// Table head row, so every table on the site shares one header treatment.
export function Th({ children, className = '' }) {
  return (
    <th className={`py-2.5 px-4 text-left text-[11px] font-semibold uppercase tracking-[0.06em] ${className}`}
      style={{ background: C.head, color: C.muted }}>
      {children}
    </th>
  );
}
