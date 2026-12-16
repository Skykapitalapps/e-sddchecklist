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
        className={`rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0] focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10 ${width} text-left flex items-center justify-between gap-2`}>
        <span className={picked.length ? 'text-[#1E1C10] font-medium' : 'text-[#74777C]'}>{summary}</span>
        <span className="text-[#8c826e] text-[11px] shrink-0">▾</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute z-40 mt-1.5 w-72 max-h-80 overflow-y-auto rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_8px_24px_-6px_rgba(16,24,40,0.12)] p-1.5">
            {allOptions.length === 0 && <p className="px-3 py-2 text-[12px] text-[#8c826e]">{emptyText}</p>}
            {sections.map((g, gi) => (
              <div key={g.label ?? gi} className={gi > 0 ? 'mt-1.5 pt-1.5 border-t border-[#e5dcbf]' : ''}>
                {g.label && (
                  <div className="flex items-center justify-between px-3 pt-1.5 pb-1">
                    <span className="text-[11px] font-semibold text-[#74777C] uppercase tracking-[0.08em]">{g.label}</span>
                    <button type="button"
                      onClick={() => {
                        const vals = g.options.map(o => o.value);
                        const allOn = vals.every(isOn);
                        onChange(allOn
                          ? selected.filter(v => !vals.map(asKey).includes(asKey(v)))
                          : [...selected, ...vals.filter(v => !isOn(v))]);
                      }}
                      className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#8c826e] transition hover:text-[#152238]">
                      {g.options.every(o => isOn(o.value)) ? 'none' : 'all'}
                    </button>
                  </div>
                )}
                {g.options.map(o => (
                  <label key={asKey(o.value)}
                    className={`flex items-center gap-2.5 px-3 py-1.5 text-[13px] rounded-md cursor-pointer transition hover:bg-[#faf3e0] ${
                      isOn(o.value) ? 'bg-[#faf3e0] font-medium text-[#1E1C10]' : 'text-[#1E1C10]'}`}>
                    <input type="checkbox" checked={isOn(o.value)} onChange={() => toggle(o.value)}
                      className="h-3.5 w-3.5 shrink-0 rounded border-[#d9ccb2] accent-[#152238]" />
                    {o.label}
                  </label>
                ))}
              </div>
            ))}
            {/* Un-ticking a filter is neutral and reversible: it destroys
                nothing and nothing has gone wrong. Red made it read as a
                danger, so it uses the navy ink and the sand hover the rest of
                this menu already uses. */}
            {picked.length > 0 && (
              <button type="button" onClick={() => onChange([])}
                className="w-full mt-1.5 px-3 py-1.5 text-[12px] font-semibold text-[#152238] transition hover:bg-[#faf3e0] rounded-md text-left">
                Clear selection
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
