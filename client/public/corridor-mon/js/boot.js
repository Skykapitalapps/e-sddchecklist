/* Le point d entree de la page.
 *
 * Cette page ne va chercher aucune donnee elle-meme, et c est voulu. Tout ce
 * qui est sous client/public/ est servi en statique a qui connait l URL: des
 * mesures ecrites ici seraient publiques. Les chiffres arrivent du cadre
 * parent, qui les a demandes a /api/corridor derriere l authentification.
 *
 * Tant qu ils ne sont pas arrives, la page affiche qu elle attend. Si le
 * parent n est pas la du tout -- la page ouverte directement dans un onglet --
 * elle le dit aussi, plutot que de rester vide.
 */

window.CORRIDOR = (function () {
  'use strict';

  var charts = [];
  var payload = null;

  // "paquet v3 du 16 decembre 2026" -> "pack v3, 16 December 2026".
  // Si l etiquette n a pas cette forme, on la rend telle quelle: mieux vaut
  // un libelle francais qu un libelle invente.
  var MOIS = {
    janvier: 'January', fevrier: 'February', mars: 'March', avril: 'April',
    mai: 'May', juin: 'June', juillet: 'July', aout: 'August',
    septembre: 'September', octobre: 'October', novembre: 'November',
    decembre: 'December',
  };
  function enAnglais(etiquette) {
    var t = String(etiquette || '');
    var m = t.match(/^paquet\s+(\S+)\s+du\s+(\d+)\s+(\S+)\s+(\d{4})$/i);
    if (!m) return t;
    var mois = MOIS[m[3].toLowerCase()];
    return mois ? 'pack ' + m[1] + ', ' + m[2] + ' ' + mois + ' ' + m[4] : t;
  }

  function message(hostId, text, cls) {
    var host = document.getElementById(hostId);
    if (!host) return;
    host.replaceChildren();
    var d = document.createElement('div');
    d.className = cls || 'empty';
    d.textContent = text;
    host.appendChild(d);
  }

  function waiting() {
    charts.forEach(function (c) { message(c.hostId, 'Loading readings…'); });
  }

  // Une page ouverte hors de l application n a personne pour la nourrir. Deux
  // secondes suffisent a distinguer ce cas d un reseau lent.
  var orphanTimer = null;
  function watchForOrphan() {
    orphanTimer = setTimeout(function () {
      if (payload) return;
      charts.forEach(function (c) {
        message(c.hostId, 'This page is fed by the application: open it from '
          + 'le menu Corridor Monitoring. Seule, elle n’a aucune donnee.');
      });
      var st = document.getElementById('stat');
      if (st) st.textContent = 'Waiting for data from the application.';
    }, 2500);
  }

  return {
    // Chaque graphique s inscrit au chargement de son script.
    register: function (key, init, hostId) {
      charts.push({ key: key, init: init, hostId: hostId });
      if (payload) this.render(payload);
    },

    // Appele par l application une fois le cadre charge et les donnees recues.
    render: function (data) {
      payload = data || {};
      if (orphanTimer) { clearTimeout(orphanTimer); orphanTimer = null; }
      charts.forEach(function (c) {
        var set = payload[c.key];
        if (!set) {
          message(c.hostId, 'No data received for this figure.');
          return;
        }
        try {
          c.init(set);
        } catch (e) {
          // Un graphique qui tombe ne doit pas emporter les deux autres.
          message(c.hostId, 'This figure could not be drawn: ' + e.message, 'empty');
          if (window.console) console.error('corridor/' + c.key, e);
        }
      });
      var st = document.getElementById('stat');
      if (st && payload.ratio) {
        st.textContent = payload.ratio.rows.length.toLocaleString('en-US')
          + ' comparable values · '
          + payload.ratio.dict.station.length.toLocaleString('en-US') + ' stations · '
          // built_from est ecrit DANS le paquet, qui vit dans le bucket prive
          // et porte encore son libelle francais. On le rend en anglais a
          // l affichage plutot que de regenerer et reverser 760 Ko de mesures
          // reelles pour une etiquette. Le generateur ecrit desormais l anglais,
          // donc ce repli ne servira plus apres le prochain versement.
          + enAnglais(payload.ratio.built_from);
      }
    },

    // The dashboard's own org/site filter, translated into corridor sections
    // by the React side (see corridorSectionsFor in CorridorPanel.jsx). null
    // means no narrowing.
    //
    // It is applied in TWO places on purpose, and both are needed: the section
    // <select> only offers the sections in scope, and every chart's row filter
    // drops the rest. The select alone would not do it -- its default is "all
    // sections", and "all" has to mean "all of the ones in scope", not all six
    // on the corridor.
    scope: null,
    setScope: function (sections) {
      var next = sections && sections.length ? sections.slice() : null;
      var same = (next === null && this.scope === null)
        || (next && this.scope && next.join() === this.scope.join());
      if (same) return;
      this.scope = next;
      if (payload) this.render(payload);
    },

    start: function () { waiting(); watchForOrphan(); },
  };
}());

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { window.CORRIDOR.start(); });
} else {
  window.CORRIDOR.start();
}
