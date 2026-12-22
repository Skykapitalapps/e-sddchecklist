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
        // "whole corridor" en toutes lettres : ces comptes decrivent le paquet
        // recu, jamais la selection, et sans le dire ils contredisent les
        // figures filtrees au-dessus.
        st.textContent = payload.ratio.rows.length.toLocaleString('en-US')
          + ' comparable values across the whole corridor · '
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
    // Redessine les trois figures avec les donnees deja recues. L export PDF
    // du parent s en sert : il retrecit le cadre a la largeur du papier, les
    // figures se redessinent a cette largeur, il les copie, puis il remet le
    // cadre et rappelle redraw.
    redraw: function () { if (payload) this.render(payload); },

    scope: null,
    setScope: function (sections) {
      var next = sections && sections.length ? sections.slice() : null;
      var same = (next === null && this.scope === null)
        || (next && this.scope && next.join() === this.scope.join());
      if (same) return;
      this.scope = next;
      if (payload) this.render(payload);
    },

    // La periode du tableau de bord, traduite en campagnes du corridor.
    //
    // La barre du haut affiche toujours une pastille -- YTD, Trimestre, Mois
    // -- et les trois graphiques l ignoraient completement: ils montraient
    // toutes les campagnes du jeu quoi qu il arrive. On pouvait passer la page
    // sur un seul mois sans qu ils bougent, ce qui laissait croire que les
    // mesures affichees etaient celles de ce mois.
    //
    // null veut dire "toutes". La liste ne contient que des campagnes datees;
    // les lignes de REFERENCE (Baseline ...) ne sont jamais retirees, parce
    // qu elles sont le point de comparaison et non une mesure de la periode:
    // les oter laisserait des depassements sans rien a quoi les comparer.
    periods: null,
    setPeriods: function (list) {
      var next = list && list.length ? list.slice() : null;
      var same = (next === null && this.periods === null)
        || (next && this.periods && next.join() === this.periods.join());
      if (same) return;
      this.periods = next;
      if (payload) this.render(payload);
    },

    // Vrai si la campagne doit rester a l ecran. Les trois graphiques passent
    // par ici, pour qu une seule regle decide.
    inPeriod: function (p) {
      if (!this.periods) return true;
      var s = String(p || '');
      if (!s) return true;
      if (/baseline|reference/i.test(s)) return true;
      return this.periods.indexOf(s) >= 0;
    },

    start: function () { waiting(); watchForOrphan(); },
  };
}());

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { window.CORRIDOR.start(); });
} else {
  window.CORRIDOR.start();
}
