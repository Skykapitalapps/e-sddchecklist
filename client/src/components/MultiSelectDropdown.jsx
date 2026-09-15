import { useState } from 'react';

/**
 * Checkbox dropdown used by the filter bars (sub-sections, categories...).
 * Shows "<label> — All" when nothing is ticked, the names when a few are,
 * and a count once the list gets long.
 */
export default function MultiSelectDropdown({
  label,
  options = [],          // [{ value, label }]
  selected = [],         // array of values
  onChange,
  emptyText = 'Nothing to choose from.',
  className = '',
  width = 'min-w-[170px]',
}) {
  const [open, setOpen] = useState(false);

  const asKey = v => String(v);
  const isOn = v => selected.map(asKey).includes(asKey(v));

  function toggle(value) {
    onChange(isOn(value)
      ? selected.filter(v => asKey(v) !== asKey(value))
      : [...selected, value]);
  }

  const picked = options.filter(o => isOn(o.value));
  const summary = picked.length === 0
    ? `${label} — All`
    : picked.map(o => o.label).join(', ').length <= 28
      ? picked.map(o => o.label).join(', ')
      : `${picked.length} selected`;

  return (
    <div className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className={`px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1a3c5e] ${width} text-left flex items-center justify-between gap-2`}>
        <span className={picked.length ? 'text-gray-800 font-medium' : 'text-gray-500'}>{summary}</span>
        <span className="text-gray-400 text-xs">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1 w-64 max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg p-1">
            {options.length === 0 && <p className="px-3 py-2 text-xs text-gray-400">{emptyText}</p>}
            {options.map(o => (
              <label key={asKey(o.value)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 rounded-md hover:bg-amber-50 cursor-pointer">
                <input type="checkbox" checked={isOn(o.value)} onChange={() => toggle(o.value)}
                  className="accent-[#1a3c5e]" />
                {o.label}
              </label>
            ))}
            {picked.length > 0 && (
              <button type="button" onClick={() => onChange([])}
                className="w-full mt-1 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-md text-left">
                Clear selection
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
