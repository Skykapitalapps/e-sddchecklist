// ---------------------------------------------------------------------------
// Ce que le filtre selectionne reellement, sur la carte.
//
// Extrait de PlacesMap le 21 decembre 2026 pour une raison precise: la carte
// du PDF ne filtrait pas. Elle recevait la liste complete des chantiers et les
// dessinait tous, alors que la carte a l ecran, elle, ne gardait que la
// selection. Un export fait sous filtre montrait donc les 65 chantiers avec
// une legende qui parlait d un seul.
//
// Les deux cartes lisent maintenant CETTE fonction. Deux resolveurs sur un
// meme filtre, c est un endroit de plus pour qu ils se contredisent, et ils
// se contredisaient.
//
// Fonction pure, sans React: le module du PDF est importe par node dans les
// tests et ne doit pas tirer react avec lui.
// ---------------------------------------------------------------------------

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
export function resolveScope(data, filterOrg, filterSite) {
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
}
