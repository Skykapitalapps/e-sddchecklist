import { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../api';

/* Saisie d'une campagne trimestrielle.
 *
 * Le principe est celui de Construction Progress : on choisit la période, le
 * projet et la section, et on remplit une grille. Ici les lignes sont les
 * points de mesure et les colonnes les paramètres du milieu.
 *
 * Les stations ne sont pas ressaisies : ce sont celles de la baseline ESIA
 * pour la section choisie. Une campagne mesure les mêmes points que l'état
 * initial, sinon la comparaison avant/après n'a pas de sens.
 */

const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];

function quarterOptions() {
  const y = new Date().getFullYear();
  const out = [];
  for (let yr = y - 1; yr <= y + 2; yr++) QUARTERS.forEach(q => out.push(`${q} ${yr}`));
  return out;
}

/* La limite du fichier baseline fait foi ; limit_value ne sert que si le
   fichier n'en donne pas. Les deux ne concordent pas toujours. */
function bounds(p) {
  const max = p.limit_max ?? (p.limit_min == null ? p.limit_value : null);
  const min = p.limit_min ?? null;
  return { min: min == null ? null : Number(min), max: max == null ? null : Number(max) };
}

function status(p, raw) {
  if (raw === '' || raw === null || raw === undefined) return 'empty';
  const v = Number(raw);
  if (!Number.isFinite(v)) return 'text';
  const { min, max } = bounds(p);
  // Sans limite, rien ne juge ce chiffre : il reste neutre, jamais vert.
  if (min == null && max == null) return 'nolimit';
  if (max != null && v > max) return 'over';
  if (min != null && v < min) return 'under';
  return 'ok';
}

/* Une cellule doit se lire sans la legende : vide est neutre, une valeur dans
   la limite est verte, au-dessus d'un maximum comme en dessous d'un minimum
   se remplit en rouge (les deux sont hors limite, et le bandeau les compte
   ensemble), et un texte libre reste gris. Un parametre sans aucune limite
   donne 'nolimit' : la valeur reste navy, jamais verte, car un chiffre que
   rien ne mesure ne doit pas se lire comme un chiffre valide. */
const CELL = {
  empty:   'border-[#ebdcc0] bg-white text-[#1E1C10]',
  nolimit: 'border-[#d9ccb2] bg-white text-[#1E1C10] font-semibold',
  ok:      'border-[#a7f3d0] bg-[#ecfdf5] text-[#10b981] font-semibold',
  over:    'border-[#fecaca] bg-[#fee2e2] text-[#dc2626] font-semibold',
  under:   'border-[#fecaca] bg-[#fee2e2] text-[#dc2626] font-semibold',
  text:    'border-[#ebdcc0] bg-[#faf3e0] text-[#74777C]',
};

export default function EnvCampaignGrid({ domain, projects }) {
  const [period, setPeriod] = useState('');
  const [projectId, setProjectId] = useState('');
  const [subId, setSubId] = useState('');

  const [parameters, setParameters] = useState([]);
  const [stations, setStations] = useState([]);
  const [cells, setCells] = useState({});          // station -> { [paramId]: valeur }
  const [extra, setExtra] = useState([]);          // stations ajoutées à la main
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const subSections = useMemo(
    () => projects.flatMap(p => (p.grv_sub_sections || []).map(s => ({ ...s, projectId: p.id })))
      .filter(s => !projectId || String(s.projectId) === String(projectId)),
    [projects, projectId],
  );

  const load = useCallback(async () => {
    if (!domain || !subId) { setParameters([]); setStations([]); setCells({}); return; }
    setLoading(true);
    setMsg('');
    try {
      const sp = new URLSearchParams({ domain, sub_section_id: subId });
      if (period) sp.set('period', period);
      const { data } = await api.get(`/env-monitoring/campaign/grid?${sp}`);
      setParameters(data.parameters || []);
      setStations(data.stations || []);

      // Les valeurs arrivent par prélèvement ; la grille travaille par station.
      const byStation = {};
      (data.stations || []).forEach(s => {
        byStation[s.station] = s.sample_id ? { ...(data.values?.[s.sample_id] || {}) } : {};
      });
      setCells(byStation);
      setExtra([]);
    } catch {
      setMsg('Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [domain, subId, period]);

  useEffect(() => { load(); }, [load]);

  const rows = useMemo(
    () => [...stations.map(s => s.station), ...extra].filter((v, i, a) => a.indexOf(v) === i),
    [stations, extra],
  );

  const set = (station, pid, value) =>
    setCells(c => ({ ...c, [station]: { ...(c[station] || {}), [pid]: value } }));

  const filled = rows.reduce((n, st) =>
    n + Object.values(cells[st] || {}).filter(v => v !== '' && v != null).length, 0);
  const breaches = rows.reduce((n, st) =>
    n + parameters.filter(p => ['over', 'under'].includes(status(p, cells[st]?.[p.id]))).length, 0);

  async function save() {
    if (!period || !subId) { setMsg('Choisir le trimestre et la section.'); return; }
    setSaving(true);
    setMsg('');
    try {
      const payload = {
        domain, period, project_id: projectId || null, sub_section_id: subId,
        // Une station sans aucune valeur n'est pas une visite : ne pas créer
        // un prélèvement vide qui compterait comme une campagne faite.
        rows: rows
          .map(st => ({ station: st, values: cells[st] || {} }))
          .filter(r => Object.values(r.values).some(v => v !== '' && v != null)),
      };
      if (!payload.rows.length) { setMsg('Aucune valeur saisie.'); setSaving(false); return; }
      const { data } = await api.post('/env-monitoring/campaign', payload);
      setMsg(`Enregistré : ${data.saved} point(s) pour ${data.period} (${data.campaign_date}).`);
      load();
    } catch (e) {
      setMsg(e?.response?.data?.error || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  // Le libelle est en petites capitales ; le controle qu'il entoure remet la
  // casse et l'interlettrage a zero, sinon il herite des capitales du libelle.
  const sel = 'rounded-lg border border-[#d9ccb2] bg-white px-3 py-2 text-[13px] font-medium normal-case tracking-normal text-[#1E1C10] shadow-sm focus:border-[#152238] focus:outline-none focus:ring-2 focus:ring-[#152238]/10';
  const lab = 'text-[11px] font-medium uppercase tracking-[0.08em] text-[#8c826e]';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-[#ebdcc0] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
        <label className={lab}>
          Trimestre
          <select className={`${sel} block mt-1.5`} value={period} onChange={e => setPeriod(e.target.value)}>
            <option value="">—</option>
            {quarterOptions().map(q => <option key={q} value={q}>{q}</option>)}
          </select>
        </label>
        <label className={lab}>
          Projet
          <select className={`${sel} block mt-1.5`} value={projectId}
            onChange={e => { setProjectId(e.target.value); setSubId(''); }}>
            <option value="">—</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={lab}>
          Section
          <select className={`${sel} block mt-1.5`} value={subId} onChange={e => setSubId(e.target.value)}>
            <option value="">—</option>
            {subSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>

        <div className="ml-auto flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#faf3e0] px-2.5 py-1 text-[11.5px] font-medium text-[#1E1C10] ring-1 ring-inset ring-[#ebdcc0] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8c826e]" />
            {filled} valeur(s)</span>
          {breaches > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fee2e2] px-2.5 py-1 text-[11.5px] font-semibold text-[#dc2626] ring-1 ring-inset ring-[#fecaca] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#ef4444]" />
            {breaches} hors limite</span>}
          <button type="button" onClick={save} disabled={saving || !period || !subId}
            className="rounded-lg bg-[#152238] px-3.5 py-2 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1d2e49] disabled:opacity-40">
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {msg && <p className="rounded-xl border border-[#ebdcc0] bg-[#efe8d5] px-4 py-3.5 text-[13px] font-medium text-[#1E1C10]">{msg}</p>}

      {!subId && <p className="rounded-xl border border-[#ebdcc0] bg-white px-6 py-12 text-center text-[13px] text-[#74777C] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">Choisir un trimestre et une section.</p>}

      {subId && !loading && rows.length === 0 && (
        <p className="rounded-xl border border-[#ebdcc0] bg-white px-6 py-12 text-center text-[13px] text-[#74777C] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
          Aucun point de mesure pour cette section. Les points viennent de la baseline ESIA.
        </p>
      )}

      {rows.length > 0 && (
        <div className="overflow-auto max-h-[70vh] rounded-xl border border-[#ebdcc0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]">
          <table className="text-xs border-collapse">
            <thead>
              <tr className="bg-[#faf3e0]">
                <th className="sticky left-0 top-0 z-30 bg-[#faf3e0] text-left px-4 py-2.5 border-b border-r border-[#ebdcc0] shadow-[inset_0_-1px_0_#ebdcc0,inset_-1px_0_0_#ebdcc0] min-w-[180px] text-[11px] font-semibold uppercase tracking-[0.06em] text-[#74777C] align-bottom">
                  Point de mesure
                </th>
                {parameters.map(p => {
                  const { min, max } = bounds(p);
                  const lim = max != null ? `max ${max}` : min != null ? `min ${min}` : '—';
                  const base = p.baseline_min != null && p.baseline_max != null
                    ? `${p.baseline_min}–${p.baseline_max}` : '—';
                  return (
                    <th key={p.id} className="sticky top-0 z-20 bg-[#faf3e0] px-2 py-2.5 border-b border-l border-[#ebdcc0] shadow-[inset_0_-1px_0_#ebdcc0] font-semibold text-center min-w-[92px] align-bottom">
                      <div className="text-[11.5px] font-semibold text-[#1E1C10]">{p.name}</div>
                      {p.unit && <div className="text-[10.5px] font-normal text-[#8c826e]">{p.unit}</div>}
                      <div className="mt-1.5 text-[10.5px] font-medium text-[#74777C] tabular-nums">{lim}</div>
                      {/* Une baseline douteuse ou non credible ne doit jamais
                          se lire comme une mesure ordinaire : elle passe en
                          ambre, et barree en rouge quand le fichier la rejette. */}
                      <div className={`mt-1 text-[10.5px] tabular-nums ${
                        p.baseline_confidence === 'No'
                          ? 'inline-block rounded px-1.5 py-0.5 font-semibold text-[#dc2626] bg-[#fee2e2] ring-1 ring-inset ring-[#fecaca] line-through decoration-[#ef4444]'
                          : p.baseline_confidence === 'Doubtful'
                            ? 'inline-block rounded px-1.5 py-0.5 font-semibold text-[#d97706] bg-[#fffbeb] ring-1 ring-inset ring-[#fde68a]'
                            : 'font-normal text-[#8c826e]'}`}>
                        ESIA {base}
                        {/* Huit paramètres portent une baseline que le fichier
                            juge non crédible. Comparer à celle-ci induirait en
                            erreur, donc on le dit en toutes lettres. */}
                        {p.baseline_confidence === 'No' && (
                          <span title="Baseline jugée non crédible dans le fichier ESIA"
                            className="ml-1 inline-block h-3.5 w-3.5 rounded-full bg-[#ef4444] text-[9px] font-bold leading-[14px] text-white no-underline align-middle">!</span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(st => (
                <tr key={st} className="bg-white transition-colors hover:bg-[#efe8d5]">
                  <td className="sticky left-0 z-10 bg-inherit px-4 py-1.5 border-b border-r border-[#e5dcbf] shadow-[inset_-1px_0_0_#e5dcbf] text-[12px] font-medium text-[#1E1C10] whitespace-nowrap">
                    {st}
                  </td>
                  {parameters.map(p => {
                    const v = cells[st]?.[p.id] ?? '';
                    return (
                      <td key={p.id} className="border-b border-l border-[#e5dcbf] p-1">
                        <input
                          value={v}
                          onChange={e => set(st, p.id, e.target.value)}
                          className={`w-full rounded-md border px-2 py-1.5 text-right text-[12px] tabular-nums shadow-sm outline-none transition focus:border-[#152238] focus:ring-2 focus:ring-[#152238]/10 ${CELL[status(p, v)]}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <button type="button"
          onClick={() => { const n = window.prompt('Nom du nouveau point de mesure'); if (n) setExtra(x => [...x, n.trim()]); }}
          className="rounded-lg border border-[#d9ccb2] bg-white px-3.5 py-2 text-[13px] font-semibold text-[#1E1C10] shadow-sm transition hover:bg-[#faf3e0]">
          Ajouter un point de mesure
        </button>
      )}
    </div>
  );
}
