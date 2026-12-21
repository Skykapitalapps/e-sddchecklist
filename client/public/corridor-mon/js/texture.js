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
  // Les ecouteurs ne se posent qu une fois, meme si init retourne a chaque
  // changement de perimetre.
  var branche = false;

  // Les douze classes, en sommets (sable %, argile %). Le limon est ce qui
  // reste: 100 moins les deux autres.
  var CLASSES = [
    { name: 'clay', fr: '', v: [[0, 100], [0, 60], [20, 40], [45, 40], [45, 55]] },
    { name: 'silty clay', fr: '', v: [[0, 60], [20, 40], [0, 40]] },
    { name: 'sandy clay', fr: '', v: [[45, 55], [65, 35], [45, 35]] },
    { name: 'clay loam', fr: '', v: [[20, 40], [45, 40], [45, 27], [20, 27]] },
    { name: 'silty clay loam', fr: '', v: [[0, 40], [20, 40], [20, 27], [0, 27]] },
    { name: 'sandy clay loam', fr: '', v: [[45, 35], [65, 35], [80, 20], [52, 20], [45, 27]] },
    { name: 'loam', fr: '', v: [[23, 27], [45, 27], [52, 20], [52, 7], [43, 7]] },
    { name: 'silt loam', fr: '', v: [[0, 27], [23, 27], [50, 0], [20, 0], [8, 12], [0, 12]] },
    { name: 'silt', fr: '', v: [[0, 12], [8, 12], [20, 0], [0, 0]] },
    { name: 'sandy loam', fr: '', v: [[43, 7], [52, 7], [52, 20], [80, 20], [85, 15], [70, 0], [50, 0]] },
    { name: 'loamy sand', fr: '', v: [[70, 0], [85, 15], [90, 10], [85, 0]] },
    { name: 'sand', fr: '', v: [[85, 0], [90, 10], [100, 0]] },
  ];

  // Position d un echantillon. Sommet bas-gauche: 100 % sand. Bas-droit:
  // 100 % silt. Sommet: 100 % d argile.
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
      if (!window.CORRIDOR.inPeriod(s.period)) return false;
      // Le perimetre du tableau de bord s applique EN PLUS du selecteur:
      // "toutes les sections" veut dire toutes celles du perimetre, pas les
      // six du corridor.
      if (!U.inScope(s.section)) return false;
      if (sel.section && s.section !== sel.section) return false;
      if (sel.phase === 'baseline' && s.phase !== 'baseline') return false;
      if (sel.phase === 'monitoring' && s.phase === 'baseline') return false;
      return true;
    });
  }

  function tipHtml(s, cls) {
    var h = '<b>' + (cls ? cls.name : 'outside any class') + '</b><br>';
    h += (s.printed || s.station) + '<br>';
    h += '<span class="dim">' + s.station + ' · ' + s.section + '</span><br><br>';
    h += 'Sable <b>' + U.fmt(s.sand) + ' %</b> · Limon <b>' + U.fmt(s.silt)
      + ' %</b> · Argile <b>' + U.fmt(s.clay) + ' %</b><br>';
    if (Math.abs(s.total - 100) > 0.5) {
      h += '<span class="hot">The printed values add up to ' + U.fmt(s.total)
        + ' %, not 100: they were rescaled to 100 to be placed. '
        + 'Imprime : ' + s.printed_sand + ' / ' + s.printed_silt + ' / ' + s.printed_clay
        + '.</span><br>';
    }
    h += '<span class="dim">' + s.period
      + (s.depth ? ' · depth ' + s.depth : '')
      + ' · ' + (s.phase === 'baseline' ? 'baseline' : 'site monitoring')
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
      // Meme raison que pour le profil: sur une section SBS le triangle est
      // vide par construction, le paquet n en porte aucun echantillon de
      // granulometrie. On le dit, au lieu de laisser croire a un trou.
      var scope = window.CORRIDOR && window.CORRIDOR.scope;
      var sbsSeul = scope && scope.length && scope.every(function (n) {
        return n.indexOf('SBS') === 0;
      });
      host.appendChild(U.el('div', 'empty', sbsSeul
        ? 'The triangle covers LCCH only: the pack holds no particle-size sample '
          + 'for the SBS sections.'
        : 'No sample for this selection.'));
      return;
    }

    // Plafonne a 620 au lieu de 900. Un triangle est aussi HAUT que large
    // (fois sin 60), donc 900 de large faisait 685 de haut: il remplissait
    // l ecran a lui seul et poussait les deux autres graphiques hors de vue.
    // A 620 il fait 430 de haut, lisible sans etre envahissant.
    var W = Math.max(480, Math.min(host.clientWidth || 620, 620));
    var ML = 46, MR = 128, MT = 26, MB = 46;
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
      .text('% sand');
    var lx = ML + side * 0.25, ly = MT + hgt / 2;
    svg.append('text').attr('class', 'ax-txt')
      .attr('transform', 'rotate(-60 ' + (lx - 34) + ' ' + ly + ')')
      .attr('x', lx - 34).attr('y', ly).attr('text-anchor', 'middle')
      .text('% clay');
    var rx = ML + side * 0.75;
    svg.append('text').attr('class', 'ax-txt')
      .attr('transform', 'rotate(60 ' + (rx + 34) + ' ' + ly + ')')
      .attr('x', rx + 34).attr('y', ly).attr('text-anchor', 'middle')
      .text('% silt');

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
    n1.innerHTML = '<b>' + U.plural(set.length, 'sample', 'samples') + '</b>. '
      + (ranked.length
        ? 'Dominant class: <b>' + ranked[0][0] + '</b> (' + ranked[0][1] + '), '
          + 'ahead of ' + ranked.slice(1, 4).map(function (r) { return r[0] + ' ' + r[1]; }).join(', ') + '.'
        : '')
      + (mon ? ' <b>' + mon + '</b> come from site monitoring (rings).'
        : ' All are baseline values.');
    host.appendChild(n1);

    if (deep) {
      host.appendChild(U.el('p', 'note',
        deep + ' of these samples carry a depth: section 3 analyses two '
        + 'horizons per station, 0 to 15 cm and 15 to 30 cm. Those are two distinct analyses, '
        + 'two points, not a duplicate.'));
    }

    if (rescaled.length) {
      var n3 = U.el('p', 'note warn');
      n3.innerHTML = '<b>' + U.plural(rescaled.length, 'sample', 'samples')
        + '</b> whose three shares do not add up to 100 % in the source: '
        + rescaled.map(function (s) { return s.station + ' (' + U.fmt(s.total) + ' %)'; }).join(', ')
        + '. A triangle assumes the three shares make the whole, so they were rescaled '
        + 'to 100 % to be placed. Their position is a reconstruction, not a measurement.';
      host.appendChild(n3);
    }

    if (unclassed) {
      host.appendChild(U.el('p', 'note warn',
        unclassed + ' sample(s) fall in no USDA class. That is impossible '
        + 'for a valid triplet: to be checked in the source.'));
    }

    host.appendChild(U.el('p', 'note',
      'No particle-size sample exists for SBS-S1 or SBS-S2 in the pack: '
      + 'the triangle covers LCCH only.'));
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
    [['plein', 'baseline, before works'], ['anneau', 'site monitoring']].forEach(function (m) {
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
    // Garder la section choisie : chaque filtre du tableau de bord rejoue
    // fillSelects, et sans cela le choix du lecteur revenait a "All sections".
    var gardeSection = s.value;
    // replaceChildren: setScope redessine, donc fillSelects peut tourner
    // plusieurs fois et sans cela les options se dupliquaient.
    s.replaceChildren();
    var presentes = [...new Set(D.samples.map(function (x) { return x.section; }))];
    var visibles = U.sectionsInScope(presentes);
    var all = U.el('option', null,
      visibles.length === 1 ? (U.SEC_LABEL[visibles[0]] || visibles[0]) : 'All sections');
    all.value = '';
    s.appendChild(all);
    if (visibles.length > 1) {
      visibles.forEach(function (name) {
        var o = U.el('option', null, U.SEC_LABEL[name] || name);
        o.value = name;
        s.appendChild(o);
      });
    }
    s.disabled = visibles.length <= 1;
    // Restauree seulement si encore offerte : une section sortie du perimetre
    // retombe sur "All sections", qui veut dire "toutes celles du perimetre".
    if (gardeSection && visibles.indexOf(gardeSection) !== -1) s.value = gardeSection;
  }

  function buildContext() {
    var host = document.getElementById('x-texture');
    host.replaceChildren();
    var total = D.dropped.reduce(function (a, d) { return a + d.n; }, 0);
    host.appendChild(U.el('summary', null,
      D.samples.length + ' samples drawn · ' + total
      + ' rows dropped. See the detail.'));
    var t = U.el('table');
    D.dropped.forEach(function (d) {
      var tr = U.el('tr');
      tr.appendChild(U.el('td', null, String(d.n)));
      tr.appendChild(U.el('td', null, U.motif(d.why)));
      t.appendChild(tr);
    });
    host.appendChild(t);
    host.appendChild(U.el('p', null,
      'A sample is defined by its station, its campaign, its printed code, its '
      + 'depth and its source page. Without the depth, the two horizons of '
      + 'section 3 would merge and seventy-five analyses would disappear.'));
  }

  // Les donnees viennent de l application, pas d un fichier public.
  function init(data) {
    D = data;
    fillSelects();
    buildLegend();
    buildContext();
    // Une seule fois: init retourne a chaque changement de perimetre, et sans
    // ce garde chaque passage ajouterait un ecouteur et un observateur de plus.
    if (!branche) {
      branche = true;
      ['t-section', 't-phase'].forEach(function (id) {
        document.getElementById(id).addEventListener('change', draw);
      });
      var t = null;
      new ResizeObserver(function () { clearTimeout(t); t = setTimeout(draw, 160); })
        .observe(document.getElementById('c-texture'));
    }
    draw();
  }

  window.CORRIDOR.register('texture', init, 'c-texture');
}());
