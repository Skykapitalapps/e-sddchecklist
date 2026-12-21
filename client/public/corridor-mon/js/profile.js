/* Le profil le long du corridor.
 *
 * Chaque station est placee par sa distance vers l est, depuis la station la
 * plus a l ouest. En vertical, la valeur dans son unite propre: un parametre
 * a la fois, parce que deux unites ne partagent pas un axe.
 *
 *   disque plein  : valeur de reference (avant travaux)
 *   anneau        : suivi de chantier
 *   croix         : non detecte, la valeur est sous ce seuil
 *   trait tirete  : la limite, nigeriane ou IFC
 *
 * Seul LCCH est ici. Les deux sections SBS sont a onze degres plus au nord,
 * sur un autre axe, et six pour cent de leurs stations ont des coordonnees.
 */

(function () {
  'use strict';

  var D = null;
  var C = {};    // colonne -> position
  var U = window.UI;
  // Les ecouteurs ne se posent qu une fois, meme si init retourne a chaque
  // changement de perimetre.
  var branche = false;

  // Les champs repetitifs voyagent sous forme d index dans un dictionnaire:
  // les memes noms de stations et libelles de campagne reviennent des milliers
  // de fois, et les ecrire une seule fois divise le fichier par quatre. La
  // lecture passe donc par le dictionnaire quand la colonne y figure.
  function get(p, name) {
    var v = p[C[name]];
    if (D.interned && D.interned.indexOf(name) >= 0) {
      var list = D.dict && D.dict[name];
      return (list && list[v] !== undefined) ? list[v] : '';
    }
    return v;
  }

  function label(s) {
    return (U.MEDIA[s.medium] || s.medium) + ' — ' + s.parameter
      + (s.unit ? ' (' + s.unit + ')' : '') + ', ' + s.pts.length;
  }

  function currentSeries() {
    var v = document.getElementById('p-param').value;
    for (var i = 0; i < D.series.length; i += 1) {
      if (D.series[i].key === v) return D.series[i];
    }
    return D.series[0];
  }

  function tipHtml(p, s) {
    var nd = get(p, 'nondetect');
    var h = '<b>' + s.parameter + '</b><br>';
    h += (get(p, 'lieu') || get(p, 'station')) + '<br>';
    h += '<span class="dim">' + get(p, 'station') + '</span><br><br>';
    h += 'km ' + U.fmt(get(p, 'km')) + ' eastward · '
      + get(p, 'section') + '<br>';
    h += 'Printed value: <b>' + get(p, 'imprime') + '</b><br>';
    if (nd) h += '<span class="dim">Not detected: the true value is below this threshold.</span><br>';
    // La colonne du paquet s appelle "periode" (voir series_columns) : lire
    // "period" affichait le mot undefined dans chaque infobulle.
    h += '<span class="dim">' + (get(p, 'periode') || '') + ' · '
      + (get(p, 'suivi') ? 'site monitoring' : 'baseline') + '</span><br>';
    if (get(p, 'doute')) {
      h += '<br><span class="hot">Coordinates flagged doubtful in the source:'
        + ' this point may be several kilometres from its true place.</span><br>';
    }
    h += '<br><span class="dim">' + get(p, 'source');
    var st = get(p, 'statut');
    if (st && st !== 'final') h += ' · ' + st;
    h += '</span>';
    return h;
  }

  /* L axe casse.
   *
   * Les stations couvrent 0 a 179 km, puis plus rien pendant 334 km, puis
   * 513 a 567 km. Sur un axe continu, les trois quarts de la figure sont
   * vides et la section 3 se reduit a un filet de quarante pixels: le vide
   * prend toute la place et les mesures n en ont plus.
   *
   * Alors on coupe. Le nombre de kilometres par pixel reste le meme des deux
   * cotes de la coupure, donc une distance se lit toujours de la meme facon;
   * seul le vide est comprime, et il est marque par deux traits obliques pour
   * qu on ne puisse pas lire la figure comme un corridor continu.
   */
  function makeX(ML, innerW) {
    // Les bandes de sections se recouvrent: on les fusionne pour obtenir les
    // morceaux de corridor reellement couverts.
    var ranges = D.bands.map(function (b) { return [b.from, b.to]; })
      .sort(function (a, b) { return a[0] - b[0]; });
    var segs = [];
    ranges.forEach(function (r) {
      var last = segs[segs.length - 1];
      if (last && r[0] <= last[1] + 20) { last[1] = Math.max(last[1], r[1]); }
      else { segs.push([r[0], r[1]]); }
    });

    var PAD = 9;        // un peu d air de chaque cote d un morceau
    var BREAK = 46;     // largeur donnee au vide, quel qu il soit
    var breaks = Math.max(0, segs.length - 1);
    var span = segs.reduce(function (a, s) { return a + (s[1] - s[0]); }, 0);
    var usable = innerW - breaks * BREAK - segs.length * 2 * PAD;
    var pxPerKm = span > 0 ? usable / span : 1;

    // Ou commence chaque morceau, en pixels.
    var starts = [];
    var cursor = ML;
    segs.forEach(function (s, i) {
      cursor += PAD;
      starts.push(cursor);
      cursor += (s[1] - s[0]) * pxPerKm + PAD;
      if (i < segs.length - 1) cursor += BREAK;
    });

    function at(km) {
      for (var i = 0; i < segs.length; i += 1) {
        var s = segs[i];
        if (km <= s[1] || i === segs.length - 1) {
          return starts[i] + (Math.max(km, s[0]) - s[0]) * pxPerKm;
        }
        if (km < segs[i + 1][0]) return starts[i] + (s[1] - s[0]) * pxPerKm;
      }
      return starts[0];
    }

    // Des graduations rondes, dans chaque morceau seulement: une graduation
    // au milieu du vide annoncerait une distance que la figure ne montre pas.
    var ticks = [];
    var step = span > 400 ? 50 : span > 150 ? 25 : 10;
    segs.forEach(function (s) {
      var t = Math.ceil(s[0] / step) * step;
      for (; t <= s[1]; t += step) ticks.push(t);
    });

    var gapsPx = [];
    for (var i = 0; i < segs.length - 1; i += 1) {
      gapsPx.push({
        x1: starts[i] + (segs[i][1] - segs[i][0]) * pxPerKm + PAD,
        x2: starts[i + 1] - PAD,
        km: Math.round(segs[i + 1][0] - segs[i][1]),
      });
    }

    return { at: at, ticks: ticks, gaps: gapsPx, segs: segs, right: cursor };
  }

  function draw() {
    var host = document.getElementById('c-profile');
    var notes = document.getElementById('n-profile');
    host.replaceChildren();
    notes.replaceChildren();

    var s = currentSeries();
    if (!s) { host.appendChild(U.el('div', 'empty', 'No series to draw.')); return; }

    var logWanted = document.getElementById('p-scale').value === 'log';
    // Le perimetre du tableau de bord. Cette figure n a pas de selecteur de
    // section -- elle les montre toutes le long de l axe -- donc le filtre
    // global est le SEUL qui puisse la restreindre.
    var pts = s.pts.filter(function (p) {
      return U.inScope(get(p, 'section'))
        && window.CORRIDOR.inPeriod(get(p, 'periode'));
    });
    if (!pts.length) {
      // Dire POURQUOI. Un filtre sur une section SBS vide cette figure par
      // construction -- l autre axe est a onze degres plus au nord et n a
      // presque aucune coordonnee -- et "aucune mesure" tout court laisserait
      // croire a un trou dans les donnees.
      var scope = window.CORRIDOR && window.CORRIDOR.scope;
      var sbsSeul = scope && scope.length && scope.every(function (n) {
        return n.indexOf('SBS') === 0;
      });
      host.appendChild(U.el('div', 'empty', sbsSeul
        ? 'This figure covers LCCH only: the SBS sections run along a different '
          + 'alignment and almost none of their stations carry coordinates.'
        : 'No readings for this parameter in the selected section.'));
      return;
    }

    var W = Math.max(760, host.clientWidth || 980);
    var ML = 78, MR = 108, MT = 30, MB = 46;
    var H = 400;
    var innerW = W - ML - MR;

    // --- axe horizontal : la distance vers l est ---------------------------
    var X = makeX(ML, innerW);
    var x = X.at;

    // --- axe vertical : la valeur ------------------------------------------
    var vals = pts.map(function (p) { return get(p, 'valeur'); });
    var lims = [s.ng, s.intl].filter(function (v) { return v !== null && v > 0; });
    var vMin = Math.min.apply(null, vals);
    var vMax = Math.max.apply(null, vals.concat(lims));

    // Une echelle logarithmique ne place ni le zero ni le negatif. Plutot que
    // d ecarter ces points en silence, on retombe sur le lineaire et on le dit.
    var canLog = vMin > 0;
    var useLog = logWanted && canLog;
    var y;
    if (useLog) {
      y = d3.scaleLog().domain([vMin / 1.6, vMax * 1.6]).range([H - MB, MT]);
    } else {
      var lo = Math.min(0, vMin);
      var hi = vMax * 1.08 || 1;
      y = d3.scaleLinear().domain([lo, hi]).nice().range([H - MB, MT]);
    }

    var svg = d3.select(host).append('svg')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('width', W).attr('height', H);

    // --- bandes de section, en fond ----------------------------------------
    // Les sections 1, 2 et 4 se recouvrent le long de l axe: des bandes
    // opaques les unes sur les autres cacheraient ce recouvrement. Un filet
    // en haut, par section, le montre.
    D.bands.forEach(function (b, i) {
      svg.append('rect')
        .attr('x', x(b.from)).attr('y', MT - 18 + i * 4)
        .attr('width', Math.max(1, x(b.to) - x(b.from))).attr('height', 3)
        .attr('fill', U.COL[b.section]).attr('opacity', 0.85);
      svg.append('text').attr('class', 'band-txt')
        .attr('x', (x(b.from) + x(b.to)) / 2).attr('y', MT - 22 + i * 4)
        .attr('text-anchor', 'middle').attr('fill', U.COL[b.section])
        .text(b.section.replace('LCCH-', ''));
    });

    // --- graduations --------------------------------------------------------
    var xt = X.ticks;
    svg.append('g').selectAll('line').data(xt).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', MT).attr('y2', H - MB)
      .attr('stroke', '#eef1f6').attr('stroke-width', 1);
    svg.append('g').selectAll('text').data(xt).join('text')
      .attr('class', 'tick-txt').attr('x', x).attr('y', H - MB + 16)
      .attr('text-anchor', 'middle').text(function (d) { return d; });
    svg.append('text').attr('class', 'axis-note')
      .attr('x', ML + innerW).attr('y', H - MB + 32).attr('text-anchor', 'end')
      .text('km eastward from the westernmost station (projection, not road distance)');

    var yt = useLog ? y.ticks(6) : y.ticks(6);
    svg.append('g').selectAll('line').data(yt).join('line')
      .attr('x1', ML).attr('x2', ML + innerW).attr('y1', y).attr('y2', y)
      .attr('stroke', '#f2f5f9').attr('stroke-width', 1);
    svg.append('g').selectAll('text').data(yt).join('text')
      .attr('class', 'tick-txt').attr('x', ML - 8).attr('y', function (d) { return y(d) + 3.5; })
      .attr('text-anchor', 'end').text(function (d) { return U.fmt(d); });
    if (s.unit) {
      svg.append('text').attr('class', 'axis-note')
        .attr('x', ML - 8).attr('y', MT - 10).attr('text-anchor', 'end').text(s.unit);
    }

    // --- les limites --------------------------------------------------------
    [[s.ng, 'Nigerian', '6 3'], [s.intl, 'IFC / WHO', '2 3']].forEach(function (L) {
      var v = L[0];
      if (v === null || v <= 0) return;
      if (v < y.domain()[0] || v > y.domain()[1]) return;
      svg.append('line')
        .attr('x1', ML).attr('x2', ML + innerW).attr('y1', y(v)).attr('y2', y(v))
        .attr('stroke', U.BAD).attr('stroke-width', 1.3).attr('stroke-dasharray', L[2]);
      svg.append('text').attr('class', 'lim-txt')
        .attr('x', ML + innerW + 6).attr('y', y(v) + 3.5)
        .text('limit ' + L[1]);
    });

    // --- la coupure de l axe ------------------------------------------------
    X.gaps.forEach(function (g) {
      var mid = (g.x1 + g.x2) / 2;
      svg.append('rect')
        .attr('x', g.x1).attr('y', MT - 24).attr('width', Math.max(0, g.x2 - g.x1))
        .attr('height', H - MB - MT + 26).attr('fill', '#ffffff');
      // Deux traits obliques: la marque classique d un axe coupe. Sans eux,
      // la figure se lirait comme un corridor continu.
      [-5, 4].forEach(function (d) {
        svg.append('path')
          .attr('d', 'M' + (mid + d - 4) + ',' + (H - MB + 7)
            + 'L' + (mid + d + 4) + ',' + (H - MB - 7))
          .attr('stroke', '#8d97ab').attr('stroke-width', 1.3).attr('fill', 'none');
      });
      svg.append('text').attr('class', 'gap-txt')
        .attr('x', mid).attr('y', MT + (H - MB - MT) / 2 - 6)
        .attr('text-anchor', 'middle').text('— coupure —');
      svg.append('text').attr('class', 'gap-txt')
        .attr('x', mid).attr('y', MT + (H - MB - MT) / 2 + 8)
        .attr('text-anchor', 'middle').text(g.km + ' km');
      svg.append('text').attr('class', 'gap-txt')
        .attr('x', mid).attr('y', MT + (H - MB - MT) / 2 + 21)
        .attr('text-anchor', 'middle').text('sans station');
    });

    // --- les points ---------------------------------------------------------
    pts.forEach(function (p) {
      var v = get(p, 'valeur');
      if (useLog && v <= 0) return;
      var px = x(get(p, 'km'));
      var py = y(v);
      var col = U.COL[get(p, 'section')] || '#44506a';
      var node;

      if (get(p, 'nondetect')) {
        // Une croix: ce n est pas une mesure, c est un seuil de detection.
        node = svg.append('path')
          .attr('d', 'M' + (px - 3) + ',' + (py - 3) + 'L' + (px + 3) + ',' + (py + 3)
            + 'M' + (px + 3) + ',' + (py - 3) + 'L' + (px - 3) + ',' + (py + 3))
          .attr('stroke', col).attr('stroke-width', 1.2)
          .attr('stroke-linecap', 'round').attr('opacity', 0.5);
      } else if (get(p, 'suivi')) {
        node = svg.append('circle')
          .attr('cx', px).attr('cy', py).attr('r', 3.3)
          .attr('fill', 'none').attr('stroke', col).attr('stroke-width', 1.4).attr('opacity', 0.9);
      } else {
        node = svg.append('circle')
          .attr('cx', px).attr('cy', py).attr('r', 3.1)
          .attr('fill', col).attr('opacity', 0.55);
      }
      U.hover(node, function () { return tipHtml(p, s); });
    });

    writeNotes(s, pts, useLog, logWanted, canLog, notes);
  }

  function writeNotes(s, pts, useLog, logWanted, canLog, host) {
    var nd = pts.filter(function (p) { return get(p, 'nondetect'); }).length;
    var mon = pts.filter(function (p) { return get(p, 'suivi'); }).length;
    var doubt = pts.filter(function (p) { return get(p, 'doute'); }).length;
    var secs = {};
    pts.forEach(function (p) { secs[get(p, 'section')] = (secs[get(p, 'section')] || 0) + 1; });

    var n1 = U.el('p', 'note');
    n1.innerHTML = '<b>' + U.plural(pts.length, 'point', 'points') + '</b> across '
      + Object.keys(secs).length + ' sections: '
      + Object.keys(secs).sort().map(function (k) { return k + ' ' + secs[k]; }).join(', ') + '. '
      + (mon
        ? '<b>' + mon + '</b> come from site monitoring (rings), the rest is the baseline '
          + 'from before the works (solid discs).'
        : 'All are baseline values: <b>no site monitoring</b> for this parameter.')
      + (nd ? ' <b>' + nd + '</b> are non-detections (crosses): the true value is below the '
        + 'threshold drawn, not at its height.' : '');
    host.appendChild(n1);

    if (s.ng === null && s.intl === null) {
      host.appendChild(U.el('p', 'note',
        'No numeric limit exists for this parameter: the figure shows '
        + 'values, it says nothing about compliance.'));
    }
    if (s.ngVaries || s.intlVaries) {
      host.appendChild(U.el('p', 'note warn',
        'Careful: several different limits apply to this parameter depending on '
        + 'the rows of the pack. The figure draws the first one met. To check in '
        + 'limits.csv avant tout usage externe.'));
    }
    if (logWanted && !canLog) {
      host.appendChild(U.el('p', 'note',
        'Logarithmic scale asked for but impossible here: the series holds values '
        + 'that are zero or negative, which have no place on a logarithmic axis. '
        + 'The linear scale is kept, no point was dropped.'));
    }
    if (doubt) {
      var n4 = U.el('p', 'note warn');
      n4.innerHTML = '<b>' + doubt + ' de ces points</b> come from stations whose '
        + 'coordinates are flagged doubtful in the source: coordinates borrowed from another '
        + 'point, swapped, or left as a template. Their position along the corridor '
        + 'peut etre fausse de plusieurs kilometres. Le survol le dit point par point.';
      host.appendChild(n4);
    }
  }

  function buildLegend() {
    var host = document.getElementById('l-profile');
    host.replaceChildren();
    var secs = D.bands.map(function (b) { return b.section; });
    secs.forEach(function (sname) {
      var row = U.el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 11).attr('height', 11);
      sv.append('circle').attr('cx', 5.5).attr('cy', 5.5).attr('r', 3.4)
        .attr('fill', U.COL[sname]).attr('opacity', 0.7);
      row.appendChild(sv.node());
      row.appendChild(U.el('span', null, sname));
      host.appendChild(row);
    });
    [['plein', 'baseline, before works'], ['anneau', 'site monitoring'],
      ['croix', 'not detected'], ['tirets', 'limit']].forEach(function (m) {
      var row = U.el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 15).attr('height', 11);
      if (m[0] === 'plein') {
        sv.append('circle').attr('cx', 7).attr('cy', 5.5).attr('r', 3.2).attr('fill', '#44506a');
      } else if (m[0] === 'anneau') {
        sv.append('circle').attr('cx', 7).attr('cy', 5.5).attr('r', 3.2)
          .attr('fill', 'none').attr('stroke', '#44506a').attr('stroke-width', 1.4);
      } else if (m[0] === 'croix') {
        sv.append('path').attr('d', 'M4,2.5L10,8.5M10,2.5L4,8.5')
          .attr('stroke', '#44506a').attr('stroke-width', 1.2).attr('stroke-linecap', 'round');
      } else {
        sv.append('line').attr('x1', 1).attr('x2', 14).attr('y1', 5.5).attr('y2', 5.5)
          .attr('stroke', '#b42318').attr('stroke-width', 1.3).attr('stroke-dasharray', '4 3');
      }
      row.appendChild(sv.node());
      row.appendChild(U.el('span', null, m[1]));
      host.appendChild(row);
    });
  }

  function fillParams() {
    var sel = document.getElementById('p-param');
    // replaceChildren: setScope redessine, donc fillParams peut tourner
    // plusieurs fois et sans cela chaque passage ajoutait une copie de toutes
    // les options.
    var garde = sel.value;
    sel.replaceChildren();
    var groups = {};
    D.series.forEach(function (s) { (groups[s.medium] || (groups[s.medium] = [])).push(s); });
    Object.keys(groups).sort(function (a, b) {
      return (U.MEDIA[a] || a).localeCompare(U.MEDIA[b] || b);
    }).forEach(function (m) {
      var g = document.createElement('optgroup');
      g.label = U.MEDIA[m] || m;
      groups[m].sort(function (a, b) { return b.pts.length - a.pts.length; })
        .forEach(function (s) {
          var o = U.el('option', null, s.parameter + ' (' + s.unit + '), ' + s.pts.length);
          o.value = s.key;
          g.appendChild(o);
        });
      sel.appendChild(g);
    });
    // Le parametre choisi survit a un changement de perimetre: changer de
    // chantier ne doit pas renvoyer le lecteur a PM10 alors qu il regardait
    // le plomb.
    if (garde && D.series.some(function (s) { return s.key === garde; })) {
      sel.value = garde;
      return;
    }
    // PM10 ouvre la figure: c est le parametre le plus suivi du corridor et
    // celui qui porte le plus de depassements.
    var pm = D.series.filter(function (s) { return s.parameter === 'PM10'; })[0];
    if (pm) sel.value = pm.key;
  }

  function buildContext() {
    var host = document.getElementById('x-profile');
    host.replaceChildren();
    var total = D.dropped.reduce(function (a, d) { return a + d.n; }, 0);
    host.appendChild(U.el('summary', null,
      D.stations_placees + ' LCCH stations placed, ' + D.stations_avec_doute
      + ' with doubtful coordinates · ' + total.toLocaleString('en-US')
      + ' rows not drawn. See the detail.'));
    var t = U.el('table');
    D.dropped.forEach(function (d) {
      var tr = U.el('tr');
      tr.appendChild(U.el('td', null, d.n.toLocaleString('en-US')));
      tr.appendChild(U.el('td', null, U.motif(d.why)));
      t.appendChild(tr);
    });
    host.appendChild(t);
    host.appendChild(U.el('p', null, D.projection));
    if (D.series_trop_minces) {
      host.appendChild(U.el('p', null, D.series_trop_minces
        + ' series hold fewer than eight points and are not in the list: '
        + 'at that count, a figure shows a few points, not a profile.'));
    }
  }

  // Les donnees viennent de l application, pas d un fichier public.
  function init(data) {
    D = data;
    D.series_columns.forEach(function (c, i) { C[c] = i; });
    fillParams();
    buildLegend();
    buildContext();
    // Une seule fois: init retourne a chaque changement de perimetre.
    if (!branche) {
      branche = true;
      ['p-param', 'p-scale'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', draw);
      });
      var t = null;
      new ResizeObserver(function () { clearTimeout(t); t = setTimeout(draw, 160); })
        .observe(document.getElementById('c-profile'));
    }
    draw();
  }

  window.CORRIDOR.register('profile', init, 'c-profile');
}());
