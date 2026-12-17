import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { C, TONE } from '../components/ui';

// MapLibre comes from the CDN tag in public/index.html as window.maplibregl.
// It is deliberately not bundled: CRA's minifier mangles MapLibre's web worker,
// which silently stops GeoJSON tiling, and the first thing to disappear is the
// vector layers -- the roads. See the same note in MapPage.jsx.
const maplibregl = typeof window !== 'undefined' ? window.maplibregl : null;

// Free basemap, no API key: ESRI imagery with a transparent place-name overlay.
const MAP_STYLE = {
  version: 8,
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    satellite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: 'Tiles © Esri — World Imagery',
    },
    places: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      attribution: 'Labels © Esri',
    },
  },
  layers: [
    { id: 'satellite', type: 'raster', source: 'satellite' },
    { id: 'places', type: 'raster', source: 'places', paint: { 'raster-opacity': 0.85 } },
  ],
};

// Nigeria, so the first paint is the country rather than the middle of the
// Atlantic while the geometry loads.
const NIGERIA = [[2.6, 4.2], [14.7, 13.9]];

const ROAD_COLOR = { LCCH: '#38bdf8', SBSH: '#fbbf24' };

// How each tier is drawn, and what the legend says about it. The visual
// language carries the provenance: a surveyed position is a crisp pin, a
// geocoded one is a soft dot inside a disc that says "somewhere in here".
const TIERS = {
  surveyed: { label: 'Surveyed', color: '#10b981', note: 'measured position for the yard itself' },
  geocoded: { label: 'Town located', color: '#38bdf8', note: 'the settlement the yard is named after, not the gate' },
  corridor: { label: 'Section only', color: '#fbbf24', note: 'no position; we know which section it reports to' },
  unplaced: { label: 'No location', color: '#94a3b8', note: 'nothing in any system this app can read' },
};

const ORG_CONTRACTOR = 'Hitech Construction';

// The marks the community figures are read against, named here rather than
// buried in the tiles. The closure target matches the grievance dashboard's;
// the server may send its own per section, which wins.
const CLOSURE_TARGET = 80;
const STALE_OPEN_DAYS = 90;

const fmt = (v) => (v == null ? '—' : (typeof v === 'number' ? v.toLocaleString('en-GB') : String(v)));

/** A figure with its label. An em dash whenever the value is unknown -- never a
 *  zero standing in for "not reported". */
function Fig({ label, value, tone = 'navy', suffix }) {
  const t = TONE[tone] || TONE.navy;
  const unknown = value == null;
  return (
    <div className="px-3.5 py-2.5 rounded-lg border" style={{ background: unknown ? C.sand : t.bg, borderColor: unknown ? C.line : t.border }}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.muted }}>{label}</div>
      <div className="text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums mt-1.5" style={{ color: unknown ? C.faint : t.value }}>
        {fmt(value)}{!unknown && suffix ? <span className="text-[12px] font-medium"> {suffix}</span> : null}
      </div>
    </div>
  );
}

function Block({ title, children, aside }) {
  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between gap-2 mb-2.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.muted }}>{title}</h4>
        {aside ? <span className="text-[11px] font-medium text-right tabular-nums" style={{ color: C.faint }}>{aside}</span> : null}
      </div>
      {children}
    </div>
  );
}

export default function PlacesMap({ filterOrg, filterSite, snapshot, onSelect, onClear, data, state }) {
  const holder = useRef(null);
  const map = useRef(null);
  // The scope key the camera was last moved for. It used to be a boolean "have
  // we fitted once": the map fitted to the whole country on the first payload
  // and then never moved again, so narrowing to one yard left a single dot in
  // an empty frame. A key, not a boolean, because the effect that moves the
  // camera also re-runs on renders that have nothing to do with the filter.
  const fittedScope = useRef(null);
  const [ready, setReady] = useState(false);
  const [showStations, setShowStations] = useState(false);
  // An alignment the user clicked that cannot be resolved to a single filter --
  // because it covers several register sections, or none at all. Local, because
  // there is no filter to put it in: the dashboard's scope is org + site, and
  // guessing one of three sections to make the click "work" is the kind of
  // quiet choice this screen exists to avoid.
  const [pickedAlign, setPickedAlign] = useState(null);

  // The payload is fetched by the host, not here. It needs the same data to
  // build the print-only map it injects into the frame, and that has to happen
  // whichever tab is open -- the export opens all of them, so a map that only
  // loaded when this component mounted would be missing from a PDF exported
  // from any other tab.

  const snap = useMemo(() => {
    if (!snapshot) return null;
    try { return JSON.parse(snapshot); } catch { return null; }
  }, [snapshot]);

  // The selected yard, if the current filter names one.
  const selected = useMemo(() => {
    if (!data || !filterSite) return null;
    return data.places.find(p => p.site === filterSite) || null;
  }, [data, filterSite]);

  // The highlighted alignment: the one the filter's section belongs to, or the
  // one clicked directly when it could not be resolved to a filter.
  const selectedAlignment = useMemo(() => {
    if (!data) return null;
    if (filterSite) {
      // An empty org with a site set is not drift: it is the legitimate 'all
      // organisations, this one site' state the site dropdown is built to produce
      // (it narrows its own option list by org, so the pair can never conflict).
      // Requiring both to match meant a section picked from the dropdown lit
      // nothing, and the panel read 'Pick a yard or a road' while every figure
      // below it was already scoped to that section. Section codes are unique
      // across the two roads, so an empty org can safely mean 'any'.
      const byFilter = data.alignments.features.find(a => (a.properties.sections || [])
        .some(s => s.site === filterSite && (!filterOrg || s.org === filterOrg)));
      if (byFilter) return byFilter;
      // A yard is selected, not a section: light up the alignment it reports to.
      const yard = data.places.find(p => p.site === filterSite);
      if (yard && yard.alignment_id != null) {
        return data.alignments.features.find(a => a.properties.id === yard.alignment_id) || null;
      }
      return null;
    }
    if (pickedAlign != null) {
      return data.alignments.features.find(a => a.properties.id === pickedAlign) || null;
    }
    return null;
  }, [data, filterSite, filterOrg, pickedAlign]);

  // --- what the filter actually selects ------------------------------------
  //
  // The map used to draw all 65 yards whatever the filter and only change which
  // pin was highlighted, so the filter moved a ring rather than narrowing the
  // map. This is the one place that decides what is in scope, and the pins, the
  // alignments, the counts, the off-map list and the camera all read it, so
  // they cannot disagree with each other.
  //
  // The filter is two strings and they are NOT one vocabulary:
  //   filterSite is either an ERP yard code (KATAMI-YARD, what clicking a pin
  //     sets) or a grievance-register section name (Section 1a, Kebbi Section
  //     2, what clicking a road or the dropdown's second group sets).
  //   filterOrg is either the contractor, which owns every yard in this
  //     register, or a highway as the grievance register spells it (LCCH,
  //     Sokoto Badagry).
  //
  // inSet  the yards the filter selects. They are the ONLY pins drawn, and the
  //        yards every count on this screen reports.
  //
  // Il y avait ici un nearSet: les chantiers voisins de la meme route,
  // dessines en pale pour situer la selection, jamais comptes. Retire le
  // 17 decembre 2026 a la demande du proprietaire: filtrer sur un chantier ne
  // doit laisser que lui a l ecran, et une epingle pale reste une epingle.
  // Ce que cela coutait -- une epingle seule sur une image satellite du
  // Nigeria ne dit rien de l endroit ou elle est -- est paye par le trace de
  // la route, qui lui continue d etre dessine (alignSet), et par la note qui
  // dit combien d autres chantiers s y trouvent sans les montrer.
  const scope = useMemo(() => {
    const blank = {
      key: '', kind: 'all', inSet: new Set(),
      alignSet: new Set(), fitAligns: new Set(), title: '', note: '',
    };
    if (!data) return blank;

    const key = (filterOrg || '') + '|' + (filterSite || '');
    const all = data.places;
    const aligns = data.alignments.features;
    const allIds = new Set(aligns.map(a => a.properties.id));
    const everything = {
      key,
      kind: 'all',
      inSet: new Set(all.map(p => p.site)),
      alignSet: allIds,
      fitAligns: allIds,
      title: 'No filter: every yard the register names.',
      note: '',
    };
    if (!filterSite && !filterOrg) return everything;

    if (filterSite) {
      // A site wins over an org, exactly as the dashboard's own calcs decide it
      // (orgOk in sk-calcs.js): once a site is chosen it pins the scope, and
      // narrowing again by org is what used to empty the operational tabs under
      // a section filter.
      const yard = all.find(p => p.site === filterSite);
      if (yard) {
        const near = yard.alignment_id == null ? []
          : all.filter(p => p.site !== yard.site && p.alignment_id === yard.alignment_id);
        return {
          key,
          kind: 'yard',
          inSet: new Set([yard.site]),
          alignSet: new Set(yard.alignment_id == null ? [] : [yard.alignment_id]),
          // A positioned yard is its own frame; an unplaced one has nothing to
          // fly to, so the alignment it reports to is the honest frame instead.
          fitAligns: new Set(yard.lng != null || yard.alignment_id == null ? [] : [yard.alignment_id]),
          title: yard.site_name + (yard.section ? ' \u00b7 ' + yard.section : ''),
          // La note disait que les voisins etaient dessines en pale. Ils ne le
          // sont plus, alors elle dit maintenant combien il y en a sans
          // promettre de les montrer: le compte reste utile, la promesse non.
          note: near.length
            ? near.length + ' other yard' + (near.length === 1 ? '' : 's')
              + ' sit' + (near.length === 1 ? 's' : '') + ' on this alignment.'
              + ' They are not shown and not in scope.'
            : '',
        };
      }

      // Not a yard code, so it is a grievance-register section.
      //
      // There is no section-to-yard link anywhere in this data. The only chain
      // is yard -> place-map section -> alignment -> register section, and the
      // last hop is many-to-one: alignment 38 carries Sections 1a, 1b and 1c.
      // So the finest set the data can honestly produce for a chosen section is
      // the yards filed on its ALIGNMENT, and the panel names it as exactly
      // that rather than calling them the section's yards.
      const align = aligns.find(a => (a.properties.sections || []).some(s => s.site === filterSite));
      if (align) {
        const on = all.filter(p => p.alignment_id === align.properties.id);
        return {
          key,
          kind: 'section',
          inSet: new Set(on.map(p => p.site)),
          alignSet: new Set([align.properties.id]),
          fitAligns: new Set([align.properties.id]),
          title: 'Yards the place map files on ' + align.properties.label + '.',
          note: 'The grievance register has no yard column, so this stretch of road is the '
            + 'finest link between a section and a yard that any source here carries.',
        };
      }

      // A code neither register places. Nothing is drawn rather than
      // everything: an unnarrowed map under a filter is the defect being fixed.
      return {
        key, kind: 'nothing', inSet: new Set(),
        alignSet: new Set(), fitAligns: new Set(),
        title: 'Nothing in this register is filed under ' + filterSite + '.',
        note: 'No yard is drawn rather than all of them.',
      };
    }

    // Org with no site. The contractor owns all 65, so this narrows nothing and
    // must say so instead of looking like a filter that worked.
    if (all.some(p => p.org === filterOrg)) {
      return {
        ...everything,
        kind: 'org',
        title: filterOrg + ' owns every yard in this register.',
        note: 'This filter narrows nothing on the map.',
      };
    }

    // A highway. Which road code that is comes from the alignments themselves
    // rather than a second spelling table out here: the alignment carries both
    // the road code the place map uses and the org the grievance register uses.
    const roads = new Set(aligns
      .filter(a => (a.properties.sections || []).some(s => s.org === filterOrg))
      .map(a => a.properties.road));
    if (roads.size) {
      const on = all.filter(p => p.project && roads.has(p.project));
      const ids = new Set(aligns.filter(a => roads.has(a.properties.road)).map(a => a.properties.id));
      const noRoad = all.filter(p => !p.project).length;
      const named = on.find(p => p.project_name);
      return {
        key,
        kind: 'org',
        inSet: new Set(on.map(p => p.site)),
        alignSet: ids,
        fitAligns: ids,
        title: 'Yards the place map puts on ' + (named ? named.project_name : [...roads].join(', ')) + '.',
        note: noRoad + ' of ' + all.length + ' yards carry no highway in the place map, so a '
          + 'road filter cannot reach them. They are absent here, not absent from the project.',
      };
    }

    return {
      key, kind: 'nothing', inSet: new Set(),
      alignSet: new Set(), fitAligns: new Set(),
      title: 'No yard in this register belongs to ' + filterOrg + '.',
      note: 'No yard is drawn rather than all of them.',
    };
  }, [data, filterOrg, filterSite]);

  // --- the map ------------------------------------------------------------
  useEffect(() => {
    if (!maplibregl || !holder.current || map.current) return;
    const m = new maplibregl.Map({
      container: holder.current,
      style: MAP_STYLE,
      bounds: NIGERIA,
      fitBoundsOptions: { padding: 24 },
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('load', () => {
      m.addSource('alignments', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      // A wide transparent casing first, so a 2px line is still clickable.
      m.addLayer({
        id: 'align-hit', type: 'line', source: 'alignments',
        paint: { 'line-width': 16, 'line-opacity': 0, 'line-color': '#000' },
      });
      m.addLayer({
        id: 'align-line', type: 'line', source: 'alignments',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['case', ['==', ['get', 'road'], 'SBSH'], ROAD_COLOR.SBSH, ROAD_COLOR.LCCH],
          // The roads stay drawn whatever the filter: a satellite tile with no
          // road on it gives a reader nothing to place a pin against, and the
          // two alignments are the whole frame of this map. Out of scope they
          // drop to a hairline at a fifth opacity, which reads as basemap
          // rather than as anything the filter selected.
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 6,
            ['boolean', ['get', 'in_scope'], false], 3, 2],
          'line-opacity': ['case', ['boolean', ['get', 'selected'], false], 1,
            ['boolean', ['get', 'in_scope'], false], 0.75, 0.2],
        },
      });

      m.addSource('stations', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      m.addLayer({
        id: 'station-dot', type: 'circle', source: 'stations',
        layout: { visibility: 'none' },
        paint: { 'circle-radius': 3, 'circle-color': '#a78bfa', 'circle-stroke-width': 1, 'circle-stroke-color': '#1e1b4b' },
      });

      m.addSource('yards', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      // The halo under a geocoded dot: it says the yard is somewhere in this
      // locality, which is the whole truth about a town-centre coordinate.
      m.addLayer({
        id: 'yard-halo', type: 'circle', source: 'yards',
        // In scope only. The disc is a claim -- "the yard is somewhere in
        // here" -- and a context pin is on the map to show a road's shape, not
        // to make a claim about anything.
        filter: ['all', ['==', ['get', 'tier'], 'geocoded'], ['!', ['boolean', ['get', 'context'], false]]],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 7, 10, 22, 14, 60],
          'circle-color': TIERS.geocoded.color,
          'circle-opacity': 0.16,
          'circle-stroke-width': 1,
          'circle-stroke-color': TIERS.geocoded.color,
          'circle-stroke-opacity': 0.45,
        },
      });
      m.addLayer({
        id: 'yard-dot', type: 'circle', source: 'yards',
        paint: {
          // Three standings that must never be confusable: the yard the filter
          // names, the yards in scope beside it, and the context pins that are
          // only there to give the first two a geography. Context is half the
          // size and well under half the opacity, and it carries neither halo
          // nor label, so it cannot be read as part of the selection.
          'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 9,
            ['boolean', ['get', 'context'], false], 3.5,
            ['==', ['get', 'tier'], 'surveyed'], 7, 5],
          'circle-color': ['case', ['==', ['get', 'tier'], 'surveyed'], TIERS.surveyed.color, TIERS.geocoded.color],
          'circle-opacity': ['case', ['boolean', ['get', 'context'], false], 0.4, 1],
          'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 3,
            ['boolean', ['get', 'context'], false], 1, 2],
          'circle-stroke-color': ['case', ['boolean', ['get', 'selected'], false], '#fff', '#0f172a'],
          'circle-stroke-opacity': ['case', ['boolean', ['get', 'context'], false], 0.4, 1],
        },
      });
      m.addLayer({
        id: 'yard-label', type: 'symbol', source: 'yards',
        minzoom: 7,
        // A named pin reads as one the page is reporting on, so only in-scope
        // yards get a name.
        filter: ['!', ['boolean', ['get', 'context'], false]],
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 11,
          'text-offset': [0, 1.3],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: { 'text-color': '#fff', 'text-halo-color': '#0f172a', 'text-halo-width': 1.6 },
      });

      ['yard-dot', 'yard-halo', 'align-hit'].forEach(id => {
        m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
        m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
      });
      setReady(true);
    });
    map.current = m;
    return () => { try { m.remove(); } catch { /* already gone */ } map.current = null; };
  }, []);

  // Click handlers are re-bound when onSelect changes, so they never close over
  // a stale callback.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const onYard = (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      setPickedAlign(null);
      onSelect(ORG_CONTRACTOR, f.properties.site);
    };
    const onAlign = (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      let secs = f.properties.sections;
      if (typeof secs === 'string') { try { secs = JSON.parse(secs); } catch { secs = []; } }
      setPickedAlign(f.properties.id);
      // One section: filter to it. Several or none: picking one would be
      // arbitrary, so the filter is cleared and the panel offers the choice.
      if (Array.isArray(secs) && secs.length === 1) onSelect(secs[0].org, secs[0].site);
      else onSelect(null, null);
    };
    m.on('click', 'yard-dot', onYard);
    m.on('click', 'yard-halo', onYard);
    m.on('click', 'align-hit', onAlign);
    return () => {
      m.off('click', 'yard-dot', onYard);
      m.off('click', 'yard-halo', onYard);
      m.off('click', 'align-hit', onAlign);
    };
  }, [ready, onSelect]);

  // Feed the sources.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !data) return;

    const alignFeatures = data.alignments.features.map(f => ({
      ...f,
      properties: {
        ...f.properties,
        sections: JSON.stringify(f.properties.sections || []),
        selected: selectedAlignment ? selectedAlignment.properties.id === f.properties.id : false,
        in_scope: scope.alignSet.has(f.properties.id),
      },
    }));
    m.getSource('alignments').setData({ type: 'FeatureCollection', features: alignFeatures });

    // Out-of-scope yards are not emitted at all. A pin that is merely dimmed is
    // still a pin, and the complaint this answers is that every yard in the
    // register stayed on the map under every filter.
    //
    // inSet seul, plus nearSet: filtrer sur un chantier ne doit laisser que
    // lui. Les voisins de la meme route etaient dessines en pale pour situer
    // la selection, mais une epingle pale reste une epingle et le proprietaire
    // a demande qu il n en reste qu une. Le trace de la route, lui, continue
    // d etre dessine -- il vient de alignSet, pas d ici -- donc l epingle
    // garde de quoi se situer sans qu un autre chantier soit a l ecran.
    const pins = data.places
      .filter(p => p.lng != null && p.lat != null && scope.inSet.has(p.site))
      .map(p => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: {
          site: p.site,
          name: p.site_name,
          tier: p.tier,
          selected: p.site === filterSite,
          context: !scope.inSet.has(p.site),
        },
      }));
    m.getSource('yards').setData({ type: 'FeatureCollection', features: pins });

    m.getSource('stations').setData({
      type: 'FeatureCollection',
      features: (data.stations || []).map(s => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
        properties: { station: s.station, domain: s.domain },
      })),
    });

  }, [ready, data, filterSite, selectedAlignment, scope]);

  // The camera, moved when and only when the scope changes.
  //
  // This effect re-runs whenever the data or the lit alignment changes too, so
  // the guard is the scope key rather than a boolean: without it the map would
  // yank itself back to the fit on every unrelated render, and with the old
  // fit-once boolean it never moved at all and a one-yard selection sat
  // invisible in a view of the whole country.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !data) return;
    if (fittedScope.current === scope.key) return;
    const first = fittedScope.current === null;
    fittedScope.current = scope.key;

    const b = new maplibregl.LngLatBounds();
    data.places.forEach(p => {
      if (p.lng != null && p.lat != null && scope.inSet.has(p.site)) b.extend([p.lng, p.lat]);
    });
    data.alignments.features.forEach(f => {
      if (!scope.fitAligns.has(f.properties.id)) return;
      const cs = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
      cs.forEach(line => line.forEach(c => b.extend(c)));
    });
    // Nothing in scope carries a position: leave the camera where it is rather
    // than flying somewhere arbitrary. The strip over the map says why the
    // pins went away.
    if (b.isEmpty()) return;
    m.fitBounds(b, {
      padding: 40,
      duration: first ? 0 : 700,
      // A single yard is a single point, so the bounds are degenerate and the
      // fit lands on whatever ceiling it is given. 12 is close enough to see
      // the compound and far enough to keep the road in frame.
      maxZoom: scope.kind === 'yard' ? 12 : 9,
    });
  }, [ready, data, scope]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (m.getLayer('station-dot')) {
      m.setLayoutProperty('station-dot', 'visibility', showStations ? 'visible' : 'none');
    }
  }, [ready, showStations]);

  // There is no separate "fly to the selected pin" effect any more. It moved
  // the camera on one rule while the fit moved it on another, and the two
  // disagreed the moment the visible set started changing with the filter.

  const pick = useCallback((p) => { setPickedAlign(null); onSelect(ORG_CONTRACTOR, p.site); }, [onSelect]);
  const clear = useCallback(() => { setPickedAlign(null); onClear(); }, [onClear]);

  // --- the off-map list ---------------------------------------------------
  //
  // Read off the same inSet as the pins. Listed separately from what is drawn,
  // these yards are still IN scope -- they just have no coordinate -- so the
  // two lists together have to add up to the scope's own total, or the panel
  // would be counting one set while the map drew another.
  const offMap = useMemo(() => {
    if (!data) return { corridor: [], unplaced: [], inScope: 0, drawn: 0 };
    const inScope = data.places.filter(p => scope.inSet.has(p.site));
    return {
      corridor: inScope.filter(p => p.tier === 'corridor'),
      unplaced: inScope.filter(p => p.tier === 'unplaced'),
      inScope: inScope.length,
      drawn: inScope.filter(p => p.lng != null && p.lat != null).length,
    };
  }, [data, scope]);

  // The tier tally the panel prints, counted over the yards in scope rather
  // than read from data.tiers, which is always the whole register of 65. Under
  // a filter those two are different numbers and only one of them matches the
  // map.
  const tierCounts = useMemo(() => {
    const out = {};
    if (data) data.places.forEach(p => { if (scope.inSet.has(p.site)) out[p.tier] = (out[p.tier] || 0) + 1; });
    return out;
  }, [data, scope]);

  // The yards in scope, for the alignment panel. Positioned first, so the list
  // reads in the same order as the eye finds them on the map.
  const scopeYards = useMemo(() => {
    if (!data) return [];
    return data.places
      .filter(p => scope.inSet.has(p.site))
      .sort((a, b) => (a.lng == null) - (b.lng == null) || a.site_name.localeCompare(b.site_name));
  }, [data, scope]);

  if (!maplibregl) {
    return <div className="text-[13px] leading-relaxed p-6 rounded-xl border shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]" style={{ background: C.white, borderColor: C.line, color: C.muted }}>
      The map library did not load, so the map cannot be drawn. Everything else on this dashboard is unaffected.
    </div>;
  }

  return (
    <div className="grid gap-5" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* ── the canvas ── */}
        <div className="rounded-xl overflow-hidden border relative shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]" style={{ borderColor: C.line, background: '#1E1C10' }}>
          <div ref={holder} style={{ height: 620 }} />

          {state === 'loading' && (
            <div className="absolute inset-0 grid place-items-center text-[13px] font-medium" style={{ color: '#ebdcc0', background: 'rgba(16,24,40,.6)' }}>
              Loading the geography…
            </div>
          )}
          {state === 'error' && (
            <div className="absolute inset-0 grid place-items-center text-[13px] font-medium px-6 text-center leading-relaxed" style={{ color: '#fecaca', background: 'rgba(16,24,40,.8)' }}>
              The places data could not be read. No positions are shown rather than guessed ones.
            </div>
          )}

          {/* ── what is drawn, and what is not ──
              A reader must never have to work out whether the map obeyed the
              filter. It says so in a sentence, with the count, above the
              picture rather than in a caption underneath it. */}
          {data && state === 'ok' && (
            <div className="absolute left-3 top-3 rounded-xl px-3.5 py-2.5 text-[11px] leading-snug shadow-[0_4px_12px_rgba(16,24,40,0.24)]"
              style={{ background: 'rgba(16,24,40,.88)', color: '#ebdcc0', border: '1px solid rgba(255,255,255,.1)', backdropFilter: 'blur(6px)', maxWidth: 340 }}>
              <div className="font-semibold tabular-nums">
                {offMap.inScope} of {data.places.length} yards in scope
                {offMap.inScope !== offMap.drawn ? ' \u00b7 ' + offMap.drawn + ' with a position' : ''}
              </div>
              {scope.title ? <div className="mt-0.5" style={{ color: '#a89f88' }}>{scope.title}</div> : null}
              {scope.note ? <div className="mt-1.5" style={{ color: '#8c826e' }}>{scope.note}</div> : null}
            </div>
          )}

          {/* ── legend ── */}
          <div className="absolute left-3 bottom-3 rounded-xl px-3.5 py-3 text-[11px] leading-snug shadow-[0_4px_12px_rgba(16,24,40,0.24)]"
            style={{ background: 'rgba(16,24,40,.88)', color: '#ebdcc0', border: '1px solid rgba(255,255,255,.1)', backdropFilter: 'blur(6px)', maxWidth: 300 }}>
            <div className="font-semibold uppercase tracking-[0.08em] mb-2" style={{ fontSize: 10, color: '#8c826e' }}>How well each position is known</div>
            {['surveyed', 'geocoded'].map(k => (
              <div key={k} className="flex items-start gap-2 mb-1.5">
                <span className="inline-block flex-shrink-0 rounded-full mt-1"
                  style={{ width: 9, height: 9, background: TIERS[k].color, border: '1.5px solid #0f172a', boxShadow: '0 0 0 1px ' + TIERS[k].color }} />
                <span><b>{TIERS[k].label}</b> — {TIERS[k].note}</span>
              </div>
            ))}
            <div className="flex items-start gap-2 mt-2 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}>
              <span className="inline-block flex-shrink-0 mt-1.5" style={{ width: 14, height: 3, background: ROAD_COLOR.LCCH }} />
              <span>Lagos–Calabar alignment</span>
            </div>
            <div className="flex items-start gap-2">
              <span className="inline-block flex-shrink-0 mt-1.5" style={{ width: 14, height: 3, background: ROAD_COLOR.SBSH }} />
              <span>Sokoto–Badagry alignment</span>
            </div>
            <label className="flex items-center gap-2 mt-2.5 pt-2 cursor-pointer" style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}>
              <input type="checkbox" checked={showStations} onChange={e => setShowStations(e.target.checked)} />
              <span className="tabular-nums">Environmental monitoring stations{data ? ' (' + data.stations.length + ')' : ''}</span>
            </label>
            {/* Marked individually rather than left to be assumed: the samples
                carry a station and a domain and no site column at all, so these
                cannot be narrowed and every one of them is shown under every
                filter. */}
            <div className="mt-1 ml-6" style={{ color: '#8c826e' }}>All of them, under every filter: the samples name no yard.</div>
          </div>

          {(filterSite || filterOrg || pickedAlign != null) && (
            <button onClick={clear}
              className="absolute right-3 top-3 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#152238] text-white ring-1 ring-white/15 shadow-sm transition hover:bg-[#1d2e49]">
              Clear selection
            </button>
          )}
        </div>

        {/* ── the panel ── */}
        <div className="rounded-xl border p-5 overflow-auto shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]" style={{ borderColor: C.line, background: C.white, maxHeight: 620 }}>
          <YardPanel data={data} selected={selected} selectedAlignment={selectedAlignment}
            snap={snap} filterSite={filterSite} onSelect={onSelect}
            scope={scope} tierCounts={tierCounts} scopeYards={scopeYards} />
        </div>
      </div>

      {/* ── what the map cannot show ── */}
      {data && (offMap.corridor.length > 0 || offMap.unplaced.length > 0) && (
        <div className="rounded-xl border p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_1px_3px_rgba(16,24,40,0.06)]" style={{ borderColor: C.line, background: C.white }}>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] tabular-nums mb-1.5" style={{ color: C.ink }}>
            Not on the map — {offMap.corridor.length + offMap.unplaced.length} of {offMap.inScope}
            {scope.kind === 'all' ? ' yards' : ' yards in this selection'}
          </h3>
          <p className="text-[12.5px] leading-relaxed mb-4" style={{ color: C.muted }}>
            These have no position anywhere in this system. They are still selectable: clicking one filters the
            whole dashboard to it, exactly as clicking a pin does.
            {scope.kind !== 'all' && ' Yards outside the current selection are not listed here either: this '
              + 'panel counts the same set the map draws.'}
          </p>
          {offMap.corridor.length > 0 && (
            <div className="mb-5">
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] tabular-nums mb-2" style={{ color: TONE.amber.value }}>
                Section known, position not ({offMap.corridor.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {offMap.corridor.map(p => (
                  <button key={p.site} onClick={() => pick(p)}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border shadow-sm transition-colors"
                    style={{
                      background: p.site === filterSite ? C.navy : C.white,
                      color: p.site === filterSite ? '#fff' : C.ink,
                      borderColor: p.site === filterSite ? C.navy : C.ctrl,
                    }}
                    title={p.evidence || ''}>
                    {p.site_name}
                    <span className="font-medium" style={{ opacity: .7 }}> · {p.alignment_label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {offMap.unplaced.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] tabular-nums mb-2" style={{ color: C.faint }}>
                No location at all ({offMap.unplaced.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {offMap.unplaced.map(p => (
                  <button key={p.site} onClick={() => pick(p)}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-medium border shadow-sm transition-colors"
                    style={{
                      background: p.site === filterSite ? C.navy : C.white,
                      color: p.site === filterSite ? '#fff' : C.muted,
                      borderColor: p.site === filterSite ? C.navy : C.line,
                    }}
                    title={p.evidence || ''}>
                    {p.site_name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The click-through panel. Every block is either real figures or an explicit
 *  statement that there are none -- a yard with no medical report gets a
 *  sentence, not a row of zeros. */
function YardPanel({ data, selected, selectedAlignment, snap, filterSite, onSelect, scope, tierCounts, scopeYards }) {
  if (!data) {
    return <p className="text-[13px]" style={{ color: C.muted }}>Loading…</p>;
  }

  // An alignment is lit and no single yard is selected -- either because a
  // stretch of road was clicked, or because the filter names a register
  // section. It used to require !filterSite, so choosing a section from the
  // dropdown lit the road and then showed "Pick a yard or a road" over it.
  if (!selected && selectedAlignment) {
    const secs = selectedAlignment.properties.sections || [];
    return (
      <div>
        <h3 className="text-[15px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>{selectedAlignment.properties.label}</h3>
        <p className="text-[12px] leading-relaxed mt-1.5" style={{ color: C.muted }}>
          {selectedAlignment.properties.road === 'SBSH' ? 'Sokoto–Badagry Super Highway' : 'Lagos–Calabar Coastal Road'}
          {' · surveyed alignment, imported as “'}{selectedAlignment.properties.source_name}{'”'}
        </p>
        {secs.length > 1 && (
          <Block title="Which section" aside={secs.length + ' on this stretch'}>
            <div className="flex flex-wrap gap-2">
              {secs.map(s => (
                <button key={s.site} onClick={() => onSelect(s.org, s.site)}
                  className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border bg-white shadow-sm transition-colors hover:bg-[#faf3e0]"
                  style={{ color: C.ink, borderColor: C.ctrl }}>
                  {s.site}
                </button>
              ))}
            </div>
          </Block>
        )}
        {secs.length === 0 && (
          <Block title="Grievances">
            <p className="text-[12px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
              No grievance section is registered against this stretch, so there are no community figures to show.
              The road is surveyed; the register simply has no entry for it.
            </p>
          </Block>
        )}

        {/* Which yards this stretch actually carries. The question the owner
            asked of the map -- why a named yard was or was not there -- is
            answered in words here rather than left to be read off the pins. */}
        <Block title="Yards on this stretch" aside={scopeYards.length ? scopeYards.length + ' in scope' : null}>
          {scopeYards.length ? (
            <>
              <div className="flex flex-wrap gap-2">
                {scopeYards.map(y => (
                  <button key={y.site} onClick={() => onSelect(ORG_CONTRACTOR, y.site)}
                    className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border bg-white shadow-sm transition-colors hover:bg-[#faf3e0]"
                    style={{ color: y.lng == null ? C.muted : C.ink, borderColor: y.lng == null ? C.line : C.ctrl }}
                    title={y.evidence || ''}>
                    {y.site_name}
                    {y.lng == null ? <span className="font-medium" style={{ opacity: .7 }}> &middot; no position</span> : null}
                  </button>
                ))}
              </div>
              <p className="text-[11.5px] leading-relaxed mt-2.5" style={{ color: C.faint }}>
                The place map files these yards on this alignment. It is the only link any source here
                carries between a yard and a road section, and it is coarser than a section: a yard
                missing from this list is one the place map has not placed, not one that is not there.
              </p>
            </>
          ) : (
            <p className="text-[12px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
              The place map files no yard on this alignment, so there is nothing to list and nothing is
              drawn. That is a gap in the place map, not a stretch of road without yards.
            </p>
          )}
        </Block>
      </div>
    );
  }

  if (!selected) {
    // The scope's own tally, never data.tiers: that one is always the whole
    // register of 65, and printing it beside a filtered map is the mismatch
    // this screen is being fixed for.
    const tiers = tierCounts || {};
    const filtered = scope.kind !== 'all';
    const total = Object.keys(tiers).reduce((n, k) => n + tiers[k], 0);
    return (
      <div>
        <h3 className="text-[15px] font-semibold tracking-[-0.01em]" style={{ color: C.ink }}>
          {filtered ? 'What is on the map' : 'Pick a yard or a road'}
        </h3>
        <p className="text-[12px] leading-relaxed mt-1.5 mb-4" style={{ color: C.muted }}>
          Clicking a pin filters this whole dashboard to that yard — HSE, Environment, Workforce and the
          Grievance Tracker all follow. Clicking an alignment filters to that road section.
        </p>
        {filtered && (
          <p className="text-[11.5px] leading-relaxed mb-4 px-3.5 py-3 rounded-lg border tabular-nums"
            style={{ background: C.sand, borderColor: C.line, color: C.ink }}>
            These counts cover the <b>{total}</b> yard{total === 1 ? '' : 's'} this filter selects, not
            the {data.places.length} in the register. {scope.title}
          </p>
        )}
        {filtered && total === 0 && (
          <p className="text-[12px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
            No yard in this register is filed under the current filter, so no pin is drawn. An empty map
            is the honest answer here; showing all 65 would not be.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          {Object.keys(TIERS).filter(k => tiers[k]).map(k => (
            <div key={k} className="px-3.5 py-3 rounded-lg border" style={{ background: C.subtle, borderColor: C.line }}>
              <div className="flex items-center gap-1.5">
                <span className="inline-block rounded-full" style={{ width: 8, height: 8, background: TIERS[k].color }} />
                <span className="text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: C.muted }}>{TIERS[k].label}</span>
              </div>
              <div className="text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums mt-2" style={{ color: C.ink }}>{tiers[k]}</div>
              <div className="text-[11px] leading-snug mt-1.5" style={{ color: C.faint }}>{TIERS[k].note}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const p = selected;
  const tier = TIERS[p.tier] || TIERS.unplaced;
  const clinic = snap && snap.clinic ? snap.clinic : null;
  const gr = snap && snap.grievances ? snap.grievances : null;
  const co = snap && snap.community ? snap.community : null;
  const sharesSection = p.section_yards && p.section_yards > 1;

  return (
    <div>
      <div className="flex items-start gap-2">
        <span className="inline-block rounded-full flex-shrink-0 mt-1.5" style={{ width: 10, height: 10, background: tier.color }} />
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold leading-tight tracking-[-0.01em]" style={{ color: C.ink }}>{p.site_name}</h3>
          <p className="text-[11.5px] font-medium mt-1" style={{ color: C.muted }}>
            {p.site_type || 'Yard'}
            {p.project_name ? ' · ' + p.project_name : ''}
            {p.section ? ' · ' + p.section : ''}
          </p>
        </div>
      </div>

      {/* Where this pin came from. The whole point of the panel. */}
      <div className="mt-3.5 px-3.5 py-3 rounded-lg text-[11.5px] leading-relaxed"
        style={{ background: C.sand, border: `1px solid ${C.line}`, color: C.ink }}>
        <b style={{ color: tier.color === '#94a3b8' ? C.muted : tier.color }}>{tier.label}.</b>{' '}
        {p.located ? <>Located: {p.located}.{' '}</> : null}
        {p.tier === 'geocoded' && <>This is the place the yard is named after, not the yard gate — expect to be some kilometres out.{' '}</>}
        {p.tier === 'surveyed' && p.accuracy_m ? <>Within about {p.accuracy_m} m.{' '}</> : null}
        {p.confidence ? <>Source confidence: {p.confidence}.{' '}</> : null}
        {p.lng != null && <span className="tabular-nums" style={{ color: C.faint }}>{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</span>}
      </div>
      {p.evidence && (
        <p className="mt-2 text-[11px] leading-relaxed" style={{ color: C.faint }}>{p.evidence}</p>
      )}
      {p.sources && p.sources.length > 0 && (
        <p className="mt-1.5 text-[11px]" style={{ color: C.faint }}>
          {p.sources.filter(s => /^https?:\/\//i.test(String(s))).map((s, i) => (
            <span key={s}>{i > 0 ? ' · ' : ''}
              {/* http(s) only: React 18 still follows a javascript: href. */}
              <a href={s} target="_blank" rel="noreferrer noopener" style={{ color: TONE.blue.value, textDecoration: 'underline' }}>
                source {i + 1}
              </a>
            </span>
          ))}
        </p>
      )}

      <Block title="On the register" aside={snap && snap.headcount_month ? snap.headcount_month : null}>
        <div className="grid grid-cols-2 gap-2.5">
          <Fig label="People on site" value={snap ? snap.headcount : null} />
          <Fig label="Yards on this section" value={p.section_yards} />
        </div>
      </Block>

      <Block title="Clinic" aside={snap && snap.clinic_month ? snap.clinic_month : null}>
        {clinic ? (
          <div className="grid grid-cols-2 gap-2.5">
            <Fig label="Consultations" value={clinic.consultations} />
            <Fig label="Referrals" value={clinic.referrals} />
            <Fig label="Injuries treated" value={clinic.recorded_injuries} tone={clinic.recorded_injuries ? 'amber' : 'navy'} />
            <Fig label="Fatalities" value={clinic.fatalities} tone={clinic.fatalities ? 'red' : 'navy'} />
            <Fig label="Major injuries" value={clinic.major_injuries} tone={clinic.major_injuries ? 'amber' : 'navy'} />
            <Fig label="Ambulance items not OK"
              value={clinic.ambulance_inspected ? clinic.ambulance_items_nok : null}
              tone={clinic.ambulance_items_nok ? 'amber' : 'navy'} />
          </div>
        ) : (
          <p className="text-[12px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
            No medical report was filed for this yard. That is not a clean record — it is no record.
          </p>
        )}
      </Block>

      <Block title="Community"
        aside={gr && snap.grievance_sections.length ? snap.grievance_sections.join(', ') : null}>
        {gr ? (
          <>
            <p className="text-[11.5px] mb-3 px-3.5 py-3 rounded-lg leading-relaxed"
              style={{ background: TONE.blue.bg, border: `1px solid ${TONE.blue.border}`, color: C.ink }}>
              These are <b>{snap.grievance_sections.join(', ')}</b>&rsquo;s figures, for the whole section — not this
              yard alone.{sharesSection ? ' ' + p.section_yards + ' yards report to it, so they all show these same numbers.' : ''}
              {' '}The register records grievances against sections; it has no yard column.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {/* Open is a plain count of work in hand, the same judgement the
                  grievance dashboard makes: navy, not a warning. And a zero is
                  neutral here too -- none of these sections is audited enough
                  for "0 overdue" to be a green all-clear. */}
              <Fig label="Open" value={gr.open} tone="navy" />
              <Fig label="Overdue" value={gr.overdue} tone={gr.overdue ? 'red' : 'navy'} />
              <Fig label="Escalated L3+" value={gr.escalated} tone={gr.escalated ? 'red' : 'navy'} />
              <Fig label="High risk" value={gr.high_risk} tone={gr.high_risk ? 'red' : 'navy'} />
              <Fig label="Received this period" value={gr.received} />
              <Fig label="Closed" value={gr.closed} />
              <Fig label="Closure rate" value={gr.closure_rate} suffix="%"
                tone={gr.closure_rate == null ? 'navy' : (gr.closure_rate >= (gr.closure_target || CLOSURE_TARGET) ? 'green' : 'amber')} />
              <Fig label="Oldest open" value={gr.oldest_open_days} suffix="days"
                tone={gr.oldest_open_days > STALE_OPEN_DAYS ? 'amber' : 'navy'} />
            </div>
            {co && (
              <div className="grid grid-cols-3 gap-2.5 mt-2.5">
                <Fig label="Environmental" value={co.env_complaints} />
                <Fig label="Security" value={co.security_grievances} />
                <Fig label="RAP open" value={co.rap_open} tone={co.rap_open ? 'amber' : 'navy'} />
              </div>
            )}
          </>
        ) : (
          <p className="text-[12px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
            No grievance section is mapped to this yard, so there are no community figures to attribute to it.
            Showing zeros here would read as a clean record.
          </p>
        )}
      </Block>

      <Block title="Not measured per yard">
        <p className="text-[11.5px] leading-relaxed px-3.5 py-3 rounded-lg border" style={{ background: C.sand, borderColor: C.line, color: C.muted }}>
          Safety (manhours, LTIFR, TRIR, trainings, inspections, toolbox talks), carbon, diesel, water, waste,
          noise, dust, environmental monitoring, lost working days and the lender obligations are not held per
          yard — only as company totals or whole-section figures. They are on the other tabs rather than
          repeated here under one pin.
        </p>
      </Block>
    </div>
  );
}
