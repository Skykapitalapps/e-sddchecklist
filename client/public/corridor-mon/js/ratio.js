/* Graphique "valeur / limite", toutes sections.
 *
 * Chaque point est une mesure divisee par la limite qui lui est opposee. A
 * gauche de la ligne rouge: sous la limite. A droite: au-dessus, et la
 * distance dit de combien de fois. L echelle est logarithmique parce que les
 * rapports vont de 0,0000009 a 1410: sur une echelle lineaire, tout sauf les
 * pires depassements s ecraserait sur le zero.
 *
 * Trois marques differentes, parce que les donnees disent trois choses:
 *   - disque plein  : une mesure, comparee directement a sa limite
 *   - cercle creux  : une mesure, mais la comparaison porte une reserve ecrite
 *   - chevron       : une non-detection. La vraie valeur est quelque part a
 *                     gauche du seuil trace. Ce n est pas une mesure.
 */

(function () {
  'use strict';

  // Les couleurs, les noms de sections et de milieux sont partages avec le
  // profil: une section ne doit pas changer de couleur d une figure a l autre.
  var U = window.UI;
  var SECTIONS = U.SECTIONS;
  var COL = U.COL;
  var BAD = U.BAD;
  var SEC_LABEL = U.SEC_LABEL;
  var MEDIA = [
    ['air', 'Air'], ['groundwater', 'Groundwater'], ['surface_water', 'Surface water'],
    ['soil', 'Soil'], ['sediment', 'Sediment'], ['noise', 'Noise'],
  ];
  // Les ecouteurs et l observateur de taille ne se posent qu une fois, meme si
  // init retourne a chaque changement de perimetre.
  var branche = false;

  var D = null;      // le fichier charge
  var IDX = {};      // colonne -> position

  // --- petits outils --------------------------------------------------------
  var el = U.el;
  var fmt = U.fmt;
  var plural = U.plural;
  var showTip = U.showTip;
  var hideTip = U.hideTip;

  function dict(name, i) {
    var list = D.dict[name];
    return (i === null || i === undefined || !list) ? '' : (list[i] === undefined ? '' : list[i]);
  }

  function get(row, col) { return row[IDX[col]]; }
  function str(row, col, name) { return dict(name, get(row, col)); }

  function tipHtml(row, ratio, which) {
    var nd = get(row, 'nondetect');
    var cav = get(row, 'caveat');
    var basis = str(row, 'basis', 'basis');
    var h = '<b>' + str(row, 'parameter', 'parameter') + '</b><br>';
    h += str(row, 'station', 'station') + '<br>';
    h += '<span class="dim">' + str(row, 'section', 'section') + ' · '
      + str(row, 'period', 'period') + '</span><br><br>';
    h += 'Printed value: <b>' + get(row, 'printed') + '</b><br>';
    if (nd) {
      h += '<span class="dim">Not detected. The true value is below this threshold,'
        + ' the point marks the detection limit.</span><br>';
    } else {
      h += (ratio > 1 ? '<span class="hot">' + fmt(ratio) + ' times the limit</span>'
        : fmt(ratio) + ' times the limit') + '<br>';
    }
    h += '<span class="dim">Limit ' + (which === 'ng' ? 'Nigerian' : 'IFC / WHO') + '</span><br>';
    if (cav) h += '<br><span class="dim">' + D.caveat_labels[cav] + '</span><br>';
    else if (basis) h += '<br><span class="dim">' + basis + '</span><br>';
    h += '<br><span class="dim">' + str(row, 'source', 'source');
    var st = str(row, 'status', 'status');
    if (st && st !== 'final') h += ' · ' + st;
    h += '</span>';
    return h;
  }

  // --- selection ------------------------------------------------------------
  function current() {
    return {
      which: document.getElementById('f-limit').value,
      medium: document.getElementById('f-medium').value,
      section: document.getElementById('f-section').value,
    };
  }

  function selectRows(sel) {
    var mi = D.dict.medium.indexOf(sel.medium);
    var si = sel.section ? D.dict.section.indexOf(sel.section) : -1;
    var rcol = IDX[sel.which === 'ng' ? 'ratio_ng' : 'ratio_intl'];
    // Le perimetre du tableau de bord, traduit en indices une seule fois.
    // Il s applique EN PLUS du selecteur: sans lui, l option "toutes les
    // sections" voudrait dire les six du corridor, y compris celles que le
    // filtre global vient d exclure.
    var scope = window.CORRIDOR && window.CORRIDOR.scope;
    var dedans = null;
    if (scope) {
      dedans = {};
      scope.forEach(function (n) {
        var k = D.dict.section.indexOf(n);
        if (k !== -1) dedans[k] = true;
      });
    }
    var out = [];
    for (var i = 0; i < D.rows.length; i += 1) {
      var r = D.rows[i];
      if (r[IDX.medium] !== mi) continue;
      if (si !== -1 && r[IDX.section] !== si) continue;
      if (dedans && !dedans[r[IDX.section]]) continue;
      // La periode du tableau de bord. IDX.period pointe une valeur internee:
      // on la redeploie par le dictionnaire avant de la comparer.
      if (IDX.period !== undefined && IDX.period !== -1
        && !window.CORRIDOR.inPeriod((D.dict.period || [])[r[IDX.period]])) continue;
      if (r[rcol] === null) continue;
      out.push(r);
    }
    return out;
  }

  // --- dessin ---------------------------------------------------------------
  function draw() {
    var sel = current();
    var host = document.getElementById('c-ratio');
    var notes = document.getElementById('n-ratio');
    host.replaceChildren();
    notes.replaceChildren();

    var rows = selectRows(sel);
    if (!rows.length) {
      host.appendChild(el('div', 'empty',
        'No reading in this medium is compared with a '
        + (sel.which === 'ng' ? 'Nigerian limit' : 'IFC / WHO limit')
        + (sel.section ? ' in ' + sel.section : '') + '.'));
      return;
    }

    var rcol = IDX[sel.which === 'ng' ? 'ratio_ng' : 'ratio_intl'];

    // Un rang par parametre, les plus charges en haut.
    var byPar = new Map();
    rows.forEach(function (r) {
      var p = str(r, 'parameter', 'parameter');
      if (!byPar.has(p)) byPar.set(p, []);
      byPar.get(p).push(r);
    });

    var params = Array.from(byPar.keys());
    params.sort(function (a, b) {
      var A = byPar.get(a), B = byPar.get(b);
      var ao = A.filter(function (r) { return r[rcol] > 1 && !get(r, 'nondetect'); }).length;
      var bo = B.filter(function (r) { return r[rcol] > 1 && !get(r, 'nondetect'); }).length;
      return bo - ao || B.length - A.length || a.localeCompare(b);
    });

    // Quelles sections sont presentes: avec "toutes", chaque parametre se
    // subdivise en couloirs, un par section. Sans cela les six sections se
    // superposeraient en un seul nuage ou plus rien ne se distingue.
    var secsPresent = SECTIONS.filter(function (s) {
      var si = D.dict.section.indexOf(s);
      return rows.some(function (r) { return r[IDX.section] === si; });
    });
    var lanes = sel.section ? [sel.section] : secsPresent;
    var multi = lanes.length > 1;

    var W = Math.max(760, host.clientWidth || 980);
    // Avec "toutes les sections", chaque parametre se subdivise en couloirs et
    // chaque couloir porte son nom. Il lui faut sa propre gouttiere, sinon le
    // nom du couloir se pose sur celui du parametre.
    var GUT = multi ? 44 : 0;
    var ML = 182 + GUT, MR = 92, MT = 26, MB = 40;
    var laneH = multi ? 15 : 30;
    var rowH = lanes.length * laneH + (multi ? 9 : 4);
    var H = MT + params.length * rowH + MB;
    var innerW = W - ML - MR;

    var vals = rows.map(function (r) { return r[rcol]; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    // La ligne de limite doit toujours etre visible, meme si rien ne
    // l approche: sinon on ne voit pas de quoi on s eloigne.
    var dlo = Math.min(lo, 1) / 2.2;
    var dhi = Math.max(hi, 1) * 2.2;

    var x = d3.scaleLog().domain([dlo, dhi]).range([ML, ML + innerW]);

    var svg = d3.select(host).append('svg')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('width', W).attr('height', H);

    // Zone au-dessus de la limite, en fond.
    if (dhi > 1) {
      svg.append('rect')
        .attr('x', x(1)).attr('y', MT - 10)
        .attr('width', Math.max(0, x(dhi) - x(1))).attr('height', H - MT - MB + 16)
        .attr('fill', '#fdf1f0');
    }

    // Graduations.
    var ticks = x.ticks(10);
    svg.append('g').selectAll('line').data(ticks).join('line')
      .attr('x1', x).attr('x2', x).attr('y1', MT - 10).attr('y2', H - MB + 2)
      .attr('stroke', '#e8ecf3').attr('stroke-width', 1);

    svg.append('g').selectAll('text').data(ticks).join('text')
      .attr('class', 'tick-txt').attr('x', x).attr('y', H - MB + 16)
      .attr('text-anchor', 'middle')
      .text(function (d) {
        var e = Math.log10(d);
        if (Math.abs(e - Math.round(e)) > 1e-6) return '';
        if (d >= 1) return String(d);
        return String(d).replace('.', ',');
      });

    svg.append('text').attr('class', 'axis-note')
      .attr('x', ML + innerW).attr('y', H - MB + 31).attr('text-anchor', 'end')
      .text('value ÷ limit (logarithmic scale)');

    // La ligne de limite.
    svg.append('line')
      .attr('x1', x(1)).attr('x2', x(1)).attr('y1', MT - 12).attr('y2', H - MB + 2)
      .attr('stroke', BAD).attr('stroke-width', 1.6);
    svg.append('text').attr('class', 'lim-txt')
      .attr('x', x(1) + 4).attr('y', MT - 15).text('limit = 1');

    // Un bruit reproductible: le meme point doit retomber au meme endroit a
    // chaque dessin, sinon la figure change toute seule sous les yeux.
    var jitter = d3.randomNormal.source(d3.randomLcg(11))(0, multi ? 0.17 : 0.3);

    params.forEach(function (p, pi) {
      var top = MT + pi * rowH;
      var mid = top + (lanes.length * laneH) / 2;
      var set = byPar.get(p);

      if (pi) {
        svg.append('line')
          .attr('x1', 10).attr('x2', ML + innerW).attr('y1', top - 4).attr('y2', top - 4)
          .attr('stroke', '#f0f3f8').attr('stroke-width', 1);
      }

      // Nom du parametre, coupe s il deborde. Le nom entier reste accessible
      // au survol, mais seulement quand il a ete coupe: un <title> ajoute a
      // chaque etiquette doublerait le texte lu par les outils d inspection.
      var room = Math.floor((ML - GUT - 24) / 6.6);
      var cut = p.length > room;
      var node = svg.append('text').attr('class', 'par-txt')
        .attr('x', ML - GUT - 12).attr('y', mid + 4).attr('text-anchor', 'end')
        .text(cut ? p.slice(0, room - 1) + '…' : p);
      if (cut) node.append('title').text(p);

      lanes.forEach(function (sname, li) {
        var si = D.dict.section.indexOf(sname);
        var mine = set.filter(function (r) { return r[IDX.section] === si; });
        var cy = top + li * laneH + laneH / 2;
        if (!mine.length) return;

        if (multi) {
          svg.append('text').attr('class', 'lane-txt')
            .attr('x', ML - 10).attr('y', cy + 3).attr('text-anchor', 'end')
            .attr('fill', COL[sname]).text(sname);
        }

        var col = COL[sname] || '#44506a';

        mine.forEach(function (r, k) {
          var v = r[rcol];
          var px = x(v);
          var py = cy + jitter() * laneH * 0.9;
          var nd = get(r, 'nondetect');
          var cav = get(r, 'caveat');
          var over = v > 1 && !nd;
          var node;

          if (nd) {
            // Chevron tourne vers la gauche: la valeur vraie est de ce cote.
            node = svg.append('path')
              .attr('d', 'M' + (px + 2.6) + ',' + (py - 3.1)
                + 'L' + (px - 2.6) + ',' + py
                + 'L' + (px + 2.6) + ',' + (py + 3.1))
              .attr('fill', 'none').attr('stroke', col)
              .attr('stroke-width', 1.25).attr('stroke-linecap', 'round')
              .attr('stroke-linejoin', 'round').attr('opacity', 0.62);
          } else if (cav) {
            node = svg.append('circle')
              .attr('cx', px).attr('cy', py).attr('r', 3.1)
              .attr('fill', 'none').attr('stroke', over ? BAD : col)
              .attr('stroke-width', 1.3).attr('opacity', 0.82);
          } else {
            node = svg.append('circle')
              .attr('cx', px).attr('cy', py).attr('r', 3.1)
              .attr('fill', over ? BAD : col).attr('opacity', over ? 0.85 : 0.6);
          }

          node.style('cursor', 'pointer')
            .on('mouseenter', function (ev) { showTip(ev, tipHtml(r, v, sel.which)); })
            .on('mousemove', function (ev) { showTip(ev, tipHtml(r, v, sel.which)); })
            .on('mouseleave', hideTip);
        });
      });

      // Le compte a droite. Le denominateur exclut les non-detections: on ne
      // peut pas dire d une valeur non detectee qu elle respecte ou non une
      // limite tant qu on ne sait pas ou elle est.
      var measured = set.filter(function (r) { return !get(r, 'nondetect'); });
      var over = measured.filter(function (r) { return r[rcol] > 1; }).length;
      var ndn = set.length - measured.length;

      var t = svg.append('text')
        .attr('class', 'cnt-txt' + (over ? ' hot' : ''))
        .attr('x', ML + innerW + 10).attr('y', mid + 4);
      t.append('tspan').text(measured.length ? over + ' / ' + measured.length : '—');
      if (ndn) {
        t.append('tspan').attr('class', 'cnt-txt').attr('fill', '#6f7b93')
          .attr('font-weight', '400').text('  +' + ndn + ' nd');
      }
    });

    svg.append('text').attr('class', 'cnt-txt')
      .attr('x', ML + innerW + 10).attr('y', MT - 15)
      .attr('font-weight', '600').attr('fill', '#44506a')
      .text('over / readings');

    writeNotes(rows, rcol, sel, notes);
  }

  // --- ce que la figure doit dire en toutes lettres -------------------------
  function writeNotes(rows, rcol, sel, host) {
    var measured = rows.filter(function (r) { return !get(r, 'nondetect'); });
    var nd = rows.length - measured.length;
    var over = measured.filter(function (r) { return r[rcol] > 1; });
    var cav = measured.filter(function (r) { return get(r, 'caveat'); });
    var overCav = over.filter(function (r) { return get(r, 'caveat'); }).length;

    var n1 = el('p', 'note');
    n1.innerHTML = '<b>' + plural(measured.length, 'reading', 'readings') + '</b> compared'
      + ' with a '
      + (sel.which === 'ng' ? 'Nigerian limit' : 'IFC / WHO limit') + '. '
      + (over.length
        ? '<b>' + over.length + '</b> are over, that is '
          + Math.round((over.length / measured.length) * 100) + ' %.'
        : 'None is over.')
      + (nd ? ' On top of those, <b>' + nd + '</b> non-detections, left out of this count: '
        + 'a non-detected value cannot be said to meet a limit '
        + 'while we do not know where it lies.' : '');
    host.appendChild(n1);

    if (overCav) {
      var n2 = el('p', 'note warn');
      n2.innerHTML = '<b>' + overCav + ' of ' + over.length + ' exceedances</b> rest on a '
        + 'comparison carrying a caveat written in the source: averaging period '
        + 'different one, or a spot sample held against an average limit. '
        + 'They are drawn as hollow circles. These are not cancelled comparisons, '
        + 'but they are not worth a reading taken under the standard conditions.';
      host.appendChild(n2);
    } else if (cav.length) {
      var n3 = el('p', 'note');
      n3.innerHTML = plural(cav.length, 'reading carries', 'readings carry') + ' a caveat of '
        + 'comparison (hollow circle), but none of them is over its limit.';
      host.appendChild(n3);
    }

    // Une section absente du filtre "toutes" merite d etre nommee: son absence
    // est une information, pas un vide.
    if (!sel.section) {
      var present = new Set(rows.map(function (r) { return str(r, 'section', 'section'); }));
      var missing = SECTIONS.filter(function (s) { return !present.has(s); });
      if (missing.length) {
        var n4 = el('p', 'note');
        n4.innerHTML = 'No comparable data for this medium: <b>'
          + missing.map(function (s) { return SEC_LABEL[s] || s; }).join(', ') + '</b>.';
        host.appendChild(n4);
      }
    }
  }

  // --- legende --------------------------------------------------------------
  function buildLegend() {
    var host = document.getElementById('l-ratio');
    host.replaceChildren();

    SECTIONS.forEach(function (s) {
      var row = el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 11).attr('height', 11);
      sv.append('circle').attr('cx', 5.5).attr('cy', 5.5).attr('r', 3.4)
        .attr('fill', COL[s]).attr('opacity', 0.75);
      row.appendChild(sv.node());
      row.appendChild(el('span', null, SEC_LABEL[s] || s));
      host.appendChild(row);
    });

    var marks = [
      ['disque', 'direct comparison'],
      ['cercle', 'comparison with a caveat'],
      ['chevron', 'not detected (value below the threshold)'],
    ];
    marks.forEach(function (m) {
      var row = el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 13).attr('height', 11);
      if (m[0] === 'disque') {
        sv.append('circle').attr('cx', 6).attr('cy', 5.5).attr('r', 3.2).attr('fill', '#44506a');
      } else if (m[0] === 'cercle') {
        sv.append('circle').attr('cx', 6).attr('cy', 5.5).attr('r', 3.2)
          .attr('fill', 'none').attr('stroke', '#44506a').attr('stroke-width', 1.3);
      } else {
        sv.append('path').attr('d', 'M8.6,2.4L3.4,5.5L8.6,8.6')
          .attr('fill', 'none').attr('stroke', '#44506a').attr('stroke-width', 1.3)
          .attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
      }
      row.appendChild(sv.node());
      row.appendChild(el('span', null, m[1]));
      host.appendChild(row);
    });
  }

  // --- ce qui a ete ecarte --------------------------------------------------
  function buildDropped() {
    var host = document.getElementById('d-ratio');
    host.replaceChildren();
    var total = D.dropped.reduce(function (a, d) { return a + d.n; }, 0);
    var sum = el('summary', null,
      'Of the ' + D.total_rows_in_source.toLocaleString('en-US') + ' rows of the source file, '
      + total.toLocaleString('en-US') + ' are not drawn. See why.');
    host.appendChild(sum);
    var t = el('table');
    D.dropped.forEach(function (d) {
      var tr = el('tr');
      tr.appendChild(el('td', null, d.n.toLocaleString('en-US')));
      tr.appendChild(el('td', null, U.motif(d.why)));
      t.appendChild(tr);
    });
    var tr2 = el('tr');
    tr2.appendChild(el('td', null, D.rows.length.toLocaleString('en-US')));
    var td = el('td', null, 'dessinables');
    td.style.fontWeight = '600';
    td.style.color = '#0f1b2d';
    tr2.appendChild(td);
    t.appendChild(tr2);
    host.appendChild(t);
  }

  // --- mise en place --------------------------------------------------------
  function fillSelects() {
    // replaceChildren et non appendChild en boucle: setScope redessine, donc
    // fillSelects peut tourner plusieurs fois, et sans cela chaque passage
    // ajoutait une copie de toutes les options.
    var m = document.getElementById('f-medium');
    var garde = m.value;
    m.replaceChildren();
    MEDIA.forEach(function (p) {
      if (D.dict.medium.indexOf(p[0]) === -1) return;
      var o = el('option', null, p[1]);
      o.value = p[0];
      m.appendChild(o);
    });
    if (garde) m.value = garde;

    var s = document.getElementById('f-section');
    // Garder la section choisie, comme le medium au-dessus : chaque filtre du
    // tableau de bord rejoue fillSelects, et sans cela le choix du lecteur
    // revenait a "All sections" a chaque coup.
    var gardeSection = s.value;
    s.replaceChildren();
    // Les sections que le tableau de bord laisse voir, et elles seules: offrir
    // une section hors perimetre produirait un graphique qui contredit le
    // filtre affiche en haut de la page.
    var visibles = U.sectionsInScope(D.dict.section);
    var all = el('option', null,
      visibles.length === 1 ? (SEC_LABEL[visibles[0]] || visibles[0]) : 'All sections');
    all.value = '';
    s.appendChild(all);
    if (visibles.length > 1) {
      visibles.forEach(function (name) {
        var o = el('option', null, SEC_LABEL[name] || name);
        o.value = name;
        s.appendChild(o);
      });
    }
    // Une seule section possible: le selecteur n a plus de choix a offrir.
    s.disabled = visibles.length <= 1;
    // Restauree seulement si elle est encore offerte : une section sortie du
    // perimetre retombe sur "All sections", qui veut dire "toutes celles du
    // perimetre".
    if (gardeSection && visibles.indexOf(gardeSection) !== -1) s.value = gardeSection;
  }

  // La page ne va rien chercher: l application lui remet les donnees, qu elle a
  // demandees a /api/corridor derriere l authentification. Voir boot.js.
  function init(data) {
    D = data;
    D.columns.forEach(function (c, i) { IDX[c] = i; });
    fillSelects();
    buildLegend();
    buildDropped();
    // Une seule fois. init retourne a chaque changement de perimetre, et sans
    // ce garde chaque passage ajoutait un ecouteur de plus et un observateur
    // de taille de plus: au troisieme filtre, draw tournait trois fois par
    // clic sur un jeu de 4 565 points.
    if (!branche) {
      branche = true;
      ['f-limit', 'f-medium', 'f-section'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', draw);
      });
      var t = null;
      new ResizeObserver(function () { clearTimeout(t); t = setTimeout(draw, 160); })
        .observe(document.getElementById('c-ratio'));
    }
    draw();
  }

  window.CORRIDOR.register('ratio', init, 'c-ratio');
}());
