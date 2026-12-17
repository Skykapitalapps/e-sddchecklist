/* Ce dont les deux graphiques ont besoin de la meme facon.
 *
 * Une infobulle, un format de nombre, un pluriel. Les garder ici evite que le
 * second graphique prenne des habitudes differentes du premier: meme nombre
 * ecrit pareil, meme bulle au meme endroit, d un bout a l autre de la page.
 */

window.UI = (function () {
  'use strict';

  var tip = null;

  function el(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined && txt !== null) n.textContent = txt;
    return n;
  }

  function showTip(ev, html) {
    if (!tip) { tip = el('div', 'tip'); document.body.appendChild(tip); }
    tip.innerHTML = html;
    tip.classList.add('on');
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > window.innerWidth - 8) x = ev.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = ev.clientY - h - 14;
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  }

  function hideTip() { if (tip) tip.classList.remove('on'); }

  // Attache les trois ecouteurs d un coup: sans mousemove la bulle reste
  // collee au premier pixel survole, sans mouseleave elle ne part jamais.
  function hover(node, html) {
    node.style('cursor', 'pointer')
      .on('mouseenter', function (ev) { showTip(ev, html()); })
      .on('mousemove', function (ev) { showTip(ev, html()); })
      .on('mouseleave', hideTip);
  }

  // Un nombre lisible, en ecriture francaise: 1410 s ecrit 1410, 0,0032 garde
  // ses chiffres significatifs plutot que de s arrondir a zero.
  function fmt(x) {
    if (x === null || x === undefined || !isFinite(x)) return '—';
    var a = Math.abs(x);
    if (a >= 1000) return Math.round(x).toLocaleString('fr-FR');
    if (a >= 100) return String(Math.round(x));
    if (a >= 10) return x.toFixed(1).replace('.', ',');
    if (a >= 1) return x.toFixed(2).replace('.', ',');
    if (a >= 0.01) return x.toFixed(3).replace('.', ',');
    if (a === 0) return '0';
    return x.toExponential(1).replace('.', ',');
  }

  function plural(n, one, many) {
    return n.toLocaleString('fr-FR') + ' ' + (n === 1 ? one : many);
  }

  // Les six sections et leurs couleurs, au meme endroit pour les deux
  // graphiques: une section ne doit pas changer de couleur d une figure a
  // l autre.
  var SECTIONS = ['LCCH-S1', 'LCCH-S2', 'LCCH-S3', 'LCCH-S4', 'SBS-S1', 'SBS-S2'];
  var COL = {
    'LCCH-S1': '#1f5fbf', 'LCCH-S2': '#00a3a1', 'LCCH-S3': '#e07b00',
    'LCCH-S4': '#7a3db8', 'SBS-S1': '#c8102e', 'SBS-S2': '#6b8e23',
  };
  var SEC_LABEL = { 'SBS-S1': 'SBS-S1 (Sokoto)', 'SBS-S2': 'SBS-S2 (Kebbi)' };
  var MEDIA = {
    air: 'Air', groundwater: 'Eau souterraine', surface_water: 'Eau de surface',
    soil: 'Sol', sediment: 'Sediment', noise: 'Bruit', meteorology: 'Meteorologie',
    vibration: 'Vibration', biota: 'Biote', drainage: 'Drainage',
  };
  var BAD = '#b42318';

  return {
    el: el, showTip: showTip, hideTip: hideTip, hover: hover,
    fmt: fmt, plural: plural,
    SECTIONS: SECTIONS, COL: COL, SEC_LABEL: SEC_LABEL, MEDIA: MEDIA, BAD: BAD,
  };
}());
