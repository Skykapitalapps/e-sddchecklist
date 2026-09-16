/**
 * The shared look of the app. Every page builds from these so headings,
 * cards, toolbars and tabs stay identical instead of each screen inventing
 * its own spacing and borders.
 */

export const NAVY = '#1a3c5e';

export function Page({ children }) {
  return (
    <div className="min-h-screen" style={{ background: '#FDF6E3' }}>
      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {children}
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-black text-[#1a3c5e] tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      {children && <div className="flex gap-2 flex-wrap items-center">{children}</div>}
    </div>
  );
}

export function Card({ children, className = '', pad = false }) {
  return (
    <div className={`bg-white rounded-2xl border border-gray-200/80 shadow-sm overflow-hidden ${pad ? 'p-5' : ''} ${className}`}>
      {children}
    </div>
  );
}

export function CardHead({ title, right, className = '' }) {
  return (
    <div className={`px-5 py-3 border-b border-gray-100 flex items-center justify-between gap-3 ${className}`}>
      <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">{title}</p>
      {right}
    </div>
  );
}

const TONES = {
  navy:  { text: 'text-[#1a3c5e]', bar: 'bg-[#1a3c5e]' },
  red:   { text: 'text-red-600',   bar: 'bg-red-500'    },
  amber: { text: 'text-amber-600', bar: 'bg-amber-400'  },
  green: { text: 'text-green-600', bar: 'bg-green-500'  },
  blue:  { text: 'text-blue-600',  bar: 'bg-blue-500'   },
};

export function Stat({ label, value, sub, tone = 'navy', onClick, active }) {
  const t = TONES[tone] || TONES.navy;
  return (
    <button onClick={onClick} disabled={!onClick}
      className={`text-left bg-white rounded-2xl border shadow-sm overflow-hidden transition-all w-full ${
        active ? 'border-[#1a3c5e] ring-2 ring-[#1a3c5e]/15' : 'border-gray-200/80'} ${
        onClick ? 'hover:shadow-md cursor-pointer' : 'cursor-default'}`}>
      <div className={`h-1 ${t.bar}`} />
      <div className="p-5">
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">{label}</p>
        <p className={`text-4xl font-black leading-none ${t.text}`}>{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-2">{sub}</p>}
      </div>
    </button>
  );
}

export function Toolbar({ children, right }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200/80 shadow-sm px-5 py-3.5 flex flex-wrap gap-2 items-center">
      {children}
      {right && <div className="ml-auto flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="flex gap-1 bg-white/80 rounded-xl p-1 border border-gray-200/80 w-fit shadow-sm flex-wrap">
      {tabs.map(t => (
        <button key={t.key} onClick={() => onChange(t.key)}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${
            active === t.key ? 'bg-[#1a3c5e] text-white shadow-sm' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="flex bg-white border border-gray-200 rounded-lg overflow-hidden">
      {options.map(([v, label]) => (
        <button key={String(v)} onClick={() => onChange(v)}
          className={`px-3 py-2 text-sm font-semibold transition-colors ${
            value === v ? 'bg-[#1a3c5e] text-white' : 'text-gray-500 hover:text-[#1a3c5e]'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export const selectCls = 'px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';
export const inputCls  = 'px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e]';

export function Empty({ title, hint }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200/80 p-12 text-center">
      <p className="text-gray-500 font-semibold">{title}</p>
      {hint && <p className="text-sm text-gray-400 mt-1">{hint}</p>}
    </div>
  );
}

export function Bar({ pct, className = '' }) {
  const colour = pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-blue-500' : pct >= 25 ? 'bg-amber-400' : 'bg-red-400';
  return (
    <div className={`h-1.5 bg-gray-100 rounded-full overflow-hidden ${className}`}>
      <div className={`h-full rounded-full transition-all ${colour}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export function Btn({ children, onClick, tone = 'ghost', disabled, type = 'button', className = '' }) {
  const tones = {
    primary: 'bg-[#1a3c5e] text-white hover:bg-[#122d47]',
    gold:    'bg-[#FFD700] text-[#1a3c5e] hover:bg-[#e6c200]',
    ghost:   'text-gray-600 border border-gray-200 bg-white hover:bg-gray-50',
    danger:  'text-red-600 border border-red-200 bg-white hover:bg-red-50',
  };
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`px-3 py-2 text-xs font-bold rounded-lg transition-colors disabled:opacity-50 ${tones[tone]} ${className}`}>
      {children}
    </button>
  );
}
