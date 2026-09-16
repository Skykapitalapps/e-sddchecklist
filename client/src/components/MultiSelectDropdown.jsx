import { useState } from 'react';

/**
 * Checkbox dropdown used by the filter bars (sub-sections, categories...).
 * Shows "<label> — All" when nothing is ticked, the names when a few are,
 * and a count once the list gets long.
 */
export default function MultiSelectDropdown({
  label,
  options = [],          // [{ value, label }]  — flat list
  groups,                // [{ label, options }] — or grouped, e.g. by project
  selected = [],         // array of values
  onChange,
  emptyText = 'Nothing to choose from.',
  className = '',
  width = 'min-w-[170px]',
}) {
  const [open, setOpen] = useState(false);

  // Grouped and flat are the same thing internally; a flat list is one
  // unnamed group, so the rest of the component does not care which it got.
  const sections = groups?.length
    ? groups.filter(g => g.options?.length)
    : (options.length ? [{ label: null, options }] : []);
  const allOptions = sections.flatMap(g => g.options);

  const asKey = v => String(v);
  const isOn = v => selected.map(asKey).includes(asKey(v));

  function toggle(value) {
    onChange(isOn(value)
      ? selected.filter(v => asKey(v) !== asKey(value))
      : [...selected, value]);
  }

  const picked = allOptions.filter(o => isOn(o.value));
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
          <div className="absolute z-40 mt-1 w-72 max-h-80 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg p-1">
            {allOptions.length === 0 && <p className="px-3 py-2 text-xs text-gray-400">{emptyText}</p>}
            {sections.map((g, gi) => (
              <div key={g.label ?? gi} className={gi > 0 ? 'mt-1 pt-1 border-t border-gray-100' : ''}>
                {g.label && (
                  <div className="flex items-center justify-between px-3 pt-1.5 pb-1">
                    <span className="text-[11px] font-bold text-[#1a3c5e] uppercase tracking-wider">{g.label}</span>
                    <button type="button"
                      onClick={() => {
                        const vals = g.options.map(o => o.value);
                        const allOn = vals.every(isOn);
                        onChange(allOn
                          ? selected.filter(v => !vals.map(asKey).includes(asKey(v)))
                          : [...selected, ...vals.filter(v => !isOn(v))]);
                      }}
                      className="text-[10px] font-semibold text-gray-400 hover:text-[#1a3c5e]">
                      {g.options.every(o => isOn(o.value)) ? 'none' : 'all'}
                    </button>
                  </div>
                )}
                {g.options.map(o => (
                  <label key={asKey(o.value)}
                    className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-700 rounded-md hover:bg-amber-50 cursor-pointer">
                    <input type="checkbox" checked={isOn(o.value)} onChange={() => toggle(o.value)}
                      className="accent-[#1a3c5e]" />
                    {o.label}
                  </label>
                ))}
              </div>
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
