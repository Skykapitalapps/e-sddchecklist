/* Le triangle de texture du sol, classification USDA.
 *
 * Trois parts qui font cent: sable, limon, argile. Un point dans le triangle
 * les porte toutes les trois a la fois, ce qu aucun graphique a deux axes ne
 * sait faire.
 *
 * Les noms de classes restent ceux de l USDA, en anglais: c est la
 * nomenclature des rapports et des normes internationales, et la traduire
 * ferait correspondre des classes francaises qui ne couvrent pas les memes
 * domaines.
 */

(function () {
  'use strict';

  var U = window.UI;
  var D = null;

  // Les douze classes, en sommets (sable %, argile %). Le limon est ce qui
  // reste: 100 moins les deux autres.
  var CLASSES = [
    { name: 'clay', fr: 'argile', v: [[0, 100], [0, 60], [20, 40], [45, 40], [45, 55]] },
    { name: 'silty clay', fr: 'argile limoneuse', v: [[0, 60], [20, 40], [0, 40]] },
    { name: 'sandy clay', fr: 'argile sableuse', v: [[45, 55], [65, 35], [45, 35]] },
    { name: 'clay loam', fr: '', v: [[20, 40], [45, 40], [45, 27], [20, 27]] },
    { name: 'silty clay loam', fr: '', v: [[0, 40], [20, 40], [20, 27], [0, 27]] },
    { name: 'sandy clay loam', fr: '', v: [[45, 35], [65, 35], [80, 20], [52, 20], [45, 27]] },
    { name: 'loam', fr: '', v: [[23, 27], [45, 27], [52, 20], [52, 7], [43, 7]] },
    { name: 'silt loam', fr: '', v: [[0, 27], [23, 27], [50, 0], [20, 0], [8, 12], [0, 12]] },
    { name: 'silt', fr: 'limon', v: [[0, 12], [8, 12], [20, 0], [0, 0]] },
    { name: 'sandy loam', fr: '', v: [[43, 7], [52, 7], [52, 20], [80, 20], [85, 15], [70, 0], [50, 0]] },
    { name: 'loamy sand', fr: '', v: [[70, 0], [85, 15], [90, 10], [85, 0]] },
    { name: 'sand', fr: 'sable', v: [[85, 0], [90, 10], [100, 0]] },
  ];

  // Position d un echantillon. Sommet bas-gauche: 100 % de sable. Bas-droit:
  // 100 % de limon. Sommet: 100 % d argile.
  function pos(sand, clay) { return [100 - sand - clay / 2, clay]; }

  // Appartenance a une classe, par lancer de rayon. La frontiere compte comme
  // dedans: un echantillon pose exactement sur une limite doit recevoir un
  // nom, pas rester sans classe.
  function inside(sand, clay, poly) {
    var hit = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      // Sur l arete ?
      var d = (xj - xi) * (clay - yi) - (yj - yi) * (sand - xi);
      if (Math.abs(d) < 1e-9
        && sand >= Math.min(xi, xj) - 1e-9 && sand <= Math.max(xi, xj) + 1e-9
        && clay >= Math.min(yi, yj) - 1e-9 && clay <= Math.max(yi, yj) + 1e-9) return true;
      if ((yi > clay) !== (yj > clay)
        && sand < (xj - xi) * (clay - yi) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }

  function classify(s) {
    for (var i = 0; i < CLASSES.length; i += 1) {
      if (inside(s.sand, s.clay, CLASSES[i].v)) return CLASSES[i];
    }
    return null;
  }

  function selected() {
    return {
      section: document.getElementById('t-section').value,
      phase: document.getElementById('t-phase').value,
    };
  }

  function pick() {
    var sel = selected();
    return D.samples.filter(function (s) {
      if (sel.section && s.section !== sel.section) return false;
      if (sel.phase === 'baseline' && s.phase !== 'baseline') return false;
      if (sel.phase === 'monitoring' && s.phase === 'baseline') return false;
      return true;
    });
  }

  function tipHtml(s, cls) {
    var h = '<b>' + (cls ? cls.name + (cls.fr ? ' (' + cls.fr + ')' : '') : 'hors classification') + '</b><br>';
    h += (s.printed || s.station) + '<br>';
    h += '<span class="dim">' + s.station + ' · ' + s.section + '</span><br><br>';
    h += 'Sable <b>' + U.fmt(s.sand) + ' %</b> · Limon <b>' + U.fmt(s.silt)
      + ' %</b> · Argile <b>' + U.fmt(s.clay) + ' %</b><br>';
    if (Math.abs(s.total - 100) > 0.5) {
      h += '<span class="hot">Les valeurs imprimees totalisent ' + U.fmt(s.total)
        + ' %, pas 100 : elles ont ete ramenees a 100 pour etre placees. '
        + 'Imprime : ' + s.printed_sand + ' / ' + s.printed_silt + ' / ' + s.printed_clay
        + '.</span><br>';
    }
    h += '<span class="dim">' + s.period
      + (s.depth ? ' · profondeur ' + s.depth : '')
      + ' · ' + (s.phase === 'baseline' ? 'reference' : 'suivi de chantier')
      + '</span><br>';
    h += '<br><span class="dim">' + s.source
      + (s.status && s.status !== 'final' ? ' · ' + s.status : '') + '</span>';
    return h;
  }

  function draw() {
    var host = document.getElementById('c-texture');
    var notes = document.getElementById('n-texture');
    host.replaceChildren();
    notes.replaceChildren();

    var set = pick();
    if (!set.length) {
      host.appendChild(U.el('div', 'empty', 'Aucun echantillon pour cette selection.'));
      return;
    }

    var W = Math.max(640, Math.min(host.clientWidth || 860, 900));
    var ML = 56, MR = 150, MT = 30, MB = 54;
    var side = W - ML - MR;
    var hgt = side * Math.sin(Math.PI / 3);
    var H = hgt + MT + MB;

    var px = function (p) { return ML + (p[0] / 100) * side; };
    var py = function (p) { return MT + hgt - (p[1] / 100) * hgt; };

    var svg = d3.select(host).append('svg')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('width', W).attr('height', H);

    // --- les classes, en fond ----------------------------------------------
    CLASSES.forEach(function (c, i) {
      var pts = c.v.map(function (v) { var p = pos(v[0], v[1]); return px(p) + ',' + py(p); });
      // Un gris tres clair, alterne, pour que les classes se distinguent sans
      // jamais concurrencer les points.
      svg.append('polygon')
        .attr('points', pts.join(' '))
        .attr('fill', i % 2 ? '#f4f6fa' : '#fafbfd')
        .attr('stroke', '#dfe4ec').attr('stroke-width', 1);
    });

    // Le nom de chaque classe, au centre de gravite de son polygone.
    CLASSES.forEach(function (c) {
      var cx = 0, cy = 0;
      c.v.forEach(function (v) { var p = pos(v[0], v[1]); cx += px(p); cy += py(p); });
      cx /= c.v.length; cy /= c.v.length;
      var words = c.name.split(' ');
      var t = svg.append('text').attr('class', 'tex-txt')
        .attr('x', cx).attr('y', cy - (words.length - 1) * 4.4).attr('text-anchor', 'middle');
      words.forEach(function (w, k) {
        t.append('tspan').attr('x', cx).attr('dy', k ? 9 : 0).text(w);
      });
    });

    // --- les trois axes -----------------------------------------------------
    var A = pos(100, 0), B = pos(0, 0), C = pos(0, 100); // sable, limon, argile
    svg.append('polygon')
      .attr('points', [A, B, C].map(function (p) { return px(p) + ',' + py(p); }).join(' '))
      .attr('fill', 'none').attr('stroke', '#0f1b2d').attr('stroke-width', 1.4);

    for (var v = 0; v <= 100; v += 10) {
      // Sable: le long du bas, de droite a gauche.
      var ps = pos(v, 0);
      svg.append('line').attr('x1', px(ps)).attr('x2', px(ps))
        .attr('y1', py(ps)).attr('y2', py(ps) + 4)
        .attr('stroke', '#6f7b93').attr('stroke-width', 1);
      svg.append('text').attr('class', 'tick-txt')
        .attr('x', px(ps)).attr('y', py(ps) + 15).attr('text-anchor', 'middle').text(v);

      // Les trois axes se rejoignent aux sommets: y ecrire les trois
      // graduations superposerait deux etiquettes dans chaque coin. L axe du
      // sable garde ses extremites, les deux autres s arretent avant.
      if (v === 0 || v === 100) continue;

      // Argile: le long du cote gauche.
      var pc = pos(100 - v, v);
      svg.append('text').attr('class', 'tick-txt')
        .attr('x', px(pc) - 9).attr('y', py(pc) + 3.5).attr('text-anchor', 'end').text(v);

      // Limon: le long du cote droit.
      var pl = pos(0, 100 - v);
      svg.append('text').attr('class', 'tick-txt')
        .attr('x', px(pl) + 9).attr('y', py(pl) + 3.5).attr('text-anchor', 'start').text(v);
    }

    svg.append('text').attr('class', 'ax-txt')
      .attr('x', ML + side / 2).attr('y', MT + hgt + 36).attr('text-anchor', 'middle')
      .text('% de sable');
    var lx = ML + side * 0.25, ly = MT + hgt / 2;
    svg.append('text').attr('class', 'ax-txt')
      .attr('transform', 'rotate(-60 ' + (lx - 34) + ' ' + ly + ')')
      .attr('x', lx - 34).attr('y', ly).attr('text-anchor', 'middle')
      .text('% d’argile');
    var rx = ML + side * 0.75;
    svg.append('text').attr('class', 'ax-txt')
      .attr('transform', 'rotate(60 ' + (rx + 34) + ' ' + ly + ')')
      .attr('x', rx + 34).attr('y', ly).attr('text-anchor', 'middle')
      .text('% de limon');

    // --- les echantillons ---------------------------------------------------
    var counts = {};
    var unclassed = 0;
    set.forEach(function (s) {
      var cls = classify(s);
      if (cls) counts[cls.name] = (counts[cls.name] || 0) + 1; else unclassed += 1;
      var p = pos(s.sand, s.clay);
      var col = U.COL[s.section] || '#44506a';
      var node;
      if (s.phase === 'baseline') {
        node = svg.append('circle').attr('cx', px(p)).attr('cy', py(p)).attr('r', 3.4)
          .attr('fill', col).attr('opacity', 0.62);
      } else {
        node = svg.append('circle').attr('cx', px(p)).attr('cy', py(p)).attr('r', 3.4)
          .attr('fill', 'none').attr('stroke', col).attr('stroke-width', 1.5).attr('opacity', 0.95);
      }
      U.hover(node, function () { return tipHtml(s, cls); });
    });

    writeNotes(set, counts, unclassed, notes);
  }

  function writeNotes(set, counts, unclassed, host) {
    var mon = set.filter(function (s) { return s.phase !== 'baseline'; }).length;
    var deep = set.filter(function (s) { return s.depth; }).length;
    var rescaled = set.filter(function (s) { return Math.abs(s.total - 100) > 0.5; });
    var ranked = Object.entries(counts).sort(function (a, b) { return b[1] - a[1]; });

    var n1 = U.el('p', 'note');
    n1.innerHTML = '<b>' + U.plural(set.length, 'echantillon', 'echantillons') + '</b>. '
      + (ranked.length
        ? 'Classe dominante : <b>' + ranked[0][0] + '</b> (' + ranked[0][1] + '), '
          + 'devant ' + ranked.slice(1, 4).map(function (r) { return r[0] + ' ' + r[1]; }).join(', ') + '.'
        : '')
      + (mon ? ' <b>' + mon + '</b> viennent du suivi de chantier (anneaux).'
        : ' Tous sont des valeurs de reference.');
    host.appendChild(n1);

    if (deep) {
      host.appendChild(U.el('p', 'note',
        deep + ' de ces echantillons portent une profondeur : la section 3 analyse deux '
        + 'horizons par station, 0 a 15 cm et 15 a 30 cm. Ce sont deux analyses distinctes, '
        + 'deux points, pas un doublon.'));
    }

    if (rescaled.length) {
      var n3 = U.el('p', 'note warn');
      n3.innerHTML = '<b>' + U.plural(rescaled.length, 'echantillon', 'echantillons')
        + '</b> dont les trois parts ne totalisent pas 100 % dans la source : '
        + rescaled.map(function (s) { return s.station + ' (' + U.fmt(s.total) + ' %)'; }).join(', ')
        + '. Un triangle suppose que les trois parts font le tout, donc ils ont ete ramenes '
        + 'a 100 % pour etre places. Leur position est une reconstruction, pas une mesure.';
      host.appendChild(n3);
    }

    if (unclassed) {
      host.appendChild(U.el('p', 'note warn',
        unclassed + ' echantillon(s) ne tombent dans aucune classe USDA. C est impossible '
        + 'pour un triplet valide : a verifier dans la source.'));
    }

    host.appendChild(U.el('p', 'note',
      'Aucun echantillon de granulometrie n existe pour SBS-S1 ni SBS-S2 dans le paquet : '
      + 'le triangle ne couvre que LCCH.'));
  }

  function buildLegend() {
    var host = document.getElementById('l-texture');
    host.replaceChildren();
    var secs = [...new Set(D.samples.map(function (s) { return s.section; }))].sort();
    secs.forEach(function (sname) {
      var row = U.el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 11).attr('height', 11);
      sv.append('circle').attr('cx', 5.5).attr('cy', 5.5).attr('r', 3.4)
        .attr('fill', U.COL[sname]).attr('opacity', 0.7);
      row.appendChild(sv.node());
      row.appendChild(U.el('span', null, sname));
      host.appendChild(row);
    });
    [['plein', 'reference, avant travaux'], ['anneau', 'suivi de chantier']].forEach(function (m) {
      var row = U.el('div', 'legend-row');
      var sv = d3.create('svg').attr('width', 13).attr('height', 11);
      if (m[0] === 'plein') {
        sv.append('circle').attr('cx', 6).attr('cy', 5.5).attr('r', 3.3).attr('fill', '#44506a');
      } else {
        sv.append('circle').attr('cx', 6).attr('cy', 5.5).attr('r', 3.3)
          .attr('fill', 'none').attr('stroke', '#44506a').attr('stroke-width', 1.5);
      }
      row.appendChild(sv.node());
      row.appendChild(U.el('span', null, m[1]));
      host.appendChild(row);
    });
  }

  function fillSelects() {
    var s = document.getElementById('t-section');
    var all = U.el('option', null, 'Toutes les sections');
    all.value = '';
    s.appendChild(all);
    [...new Set(D.samples.map(function (x) { return x.section; }))].sort().forEach(function (name) {
      var o = U.el('option', null, U.SEC_LABEL[name] || name);
      o.value = name;
      s.appendChild(o);
    });
  }

  function buildContext() {
    var host = document.getElementById('x-texture');
    host.replaceChildren();
    var total = D.dropped.reduce(function (a, d) { return a + d.n; }, 0);
    host.appendChild(U.el('summary', null,
      D.samples.length + ' echantillons traces · ' + total
      + ' lignes ecartees. Voir le detail.'));
    var t = U.el('table');
    D.dropped.forEach(function (d) {
      var tr = U.el('tr');
      tr.appendChild(U.el('td', null, String(d.n)));
      tr.appendChild(U.el('td', null, d.why));
      t.appendChild(tr);
    });
    host.appendChild(t);
    host.appendChild(U.el('p', null,
      'Un echantillon est defini par sa station, sa campagne, son code imprime, sa '
      + 'profondeur et sa page source. Sans la profondeur, les deux horizons de la '
      + 'section 3 se confondraient et soixante-quinze analyses disparaitraient.'));
  }

  // Les donnees viennent de l application, pas d un fichier public.
  function init(data) {
    D = data;
    fillSelects();
    buildLegend();
    buildContext();
    ['t-section', 't-phase'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', draw);
    });
    draw();
    var t = null;
    new ResizeObserver(function () { clearTimeout(t); t = setTimeout(draw, 160); })
      .observe(document.getElementById('c-texture'));
  }

  window.CORRIDOR.register('texture', init, 'c-texture');
}());
