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
  if (max != null && v > max) return 'over';
  if (min != null && v < min) return 'under';
  return 'ok';
}

const CELL = {
  empty: 'bg-white border-gray-200',
  ok:    'bg-white border-gray-200',
  over:  'bg-red-50 border-red-300 text-red-700 font-semibold',
  under: 'bg-amber-50 border-amber-300 text-amber-700 font-semibold',
  text:  'bg-gray-50 border-gray-200 text-gray-600',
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

  const sel = 'border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 bg-white border border-gray-200 rounded-xl p-4">
        <label className="text-xs text-gray-500">
          Trimestre
          <select className={`${sel} block mt-1`} value={period} onChange={e => setPeriod(e.target.value)}>
            <option value="">—</option>
            {quarterOptions().map(q => <option key={q} value={q}>{q}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Projet
          <select className={`${sel} block mt-1`} value={projectId}
            onChange={e => { setProjectId(e.target.value); setSubId(''); }}>
            <option value="">—</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Section
          <select className={`${sel} block mt-1`} value={subId} onChange={e => setSubId(e.target.value)}>
            <option value="">—</option>
            {subSections.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>

        <div className="ml-auto flex items-center gap-3 text-xs text-gray-500">
          <span>{filled} valeur(s)</span>
          {breaches > 0 && <span className="text-red-600 font-semibold">{breaches} hors limite</span>}
          <button type="button" onClick={save} disabled={saving || !period || !subId}
            className="bg-[#152238] text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-40">
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>

      {msg && <p className="text-sm px-1 text-gray-700">{msg}</p>}

      {!subId && <p className="text-sm text-gray-500 px-1">Choisir un trimestre et une section.</p>}

      {subId && !loading && rows.length === 0 && (
        <p className="text-sm text-gray-500 px-1">
          Aucun point de mesure pour cette section. Les points viennent de la baseline ESIA.
        </p>
      )}

      {rows.length > 0 && (
        <div className="overflow-auto border border-gray-200 rounded-xl bg-white">
          <table className="text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50">
                <th className="sticky left-0 bg-gray-50 text-left px-3 py-2 border-b border-gray-200 min-w-[180px]">
                  Point de mesure
                </th>
                {parameters.map(p => {
                  const { min, max } = bounds(p);
                  const lim = max != null ? `max ${max}` : min != null ? `min ${min}` : '—';
                  const base = p.baseline_min != null && p.baseline_max != null
                    ? `${p.baseline_min}–${p.baseline_max}` : '—';
                  return (
                    <th key={p.id} className="px-2 py-2 border-b border-l border-gray-200 font-semibold text-center min-w-[92px] align-bottom">
                      <div className="text-[#152238]">{p.name}</div>
                      {p.unit && <div className="font-normal text-gray-400">{p.unit}</div>}
                      <div className="font-normal text-gray-500 mt-1">{lim}</div>
                      <div className="font-normal text-gray-400">
                        ESIA {base}
                        {/* Huit paramètres portent une baseline que le fichier
                            juge non crédible. Comparer à celle-ci induirait en
                            erreur, donc on le dit en toutes lettres. */}
                        {p.baseline_confidence === 'No' && (
                          <span title="Baseline jugée non crédible dans le fichier ESIA"
                            className="ml-1 text-amber-600 font-semibold">!</span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map(st => (
                <tr key={st}>
                  <td className="sticky left-0 bg-white px-3 py-1.5 border-b border-gray-100 font-medium text-[#152238] whitespace-nowrap">
                    {st}
                  </td>
                  {parameters.map(p => {
                    const v = cells[st]?.[p.id] ?? '';
                    return (
                      <td key={p.id} className="border-b border-l border-gray-100 p-0">
                        <input
                          value={v}
                          onChange={e => set(st, p.id, e.target.value)}
                          className={`w-full px-2 py-1.5 text-center outline-none border ${CELL[status(p, v)]}`}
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
          className="text-xs text-gray-500 underline px-1">
          Ajouter un point de mesure
        </button>
      )}
    </div>
  );
}
