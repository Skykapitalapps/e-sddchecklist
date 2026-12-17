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
    charts.forEach(function (c) { message(c.hostId, 'Chargement des mesures…'); });
  }

  // Une page ouverte hors de l application n a personne pour la nourrir. Deux
  // secondes suffisent a distinguer ce cas d un reseau lent.
  var orphanTimer = null;
  function watchForOrphan() {
    orphanTimer = setTimeout(function () {
      if (payload) return;
      charts.forEach(function (c) {
        message(c.hostId, 'Cette page se nourrit de l’application : ouvrez-la depuis '
          + 'le menu Corridor Monitoring. Seule, elle n’a aucune donnee.');
      });
      var st = document.getElementById('stat');
      if (st) st.textContent = 'En attente des donnees de l’application.';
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
          message(c.hostId, 'Aucune donnee recue pour cette figure.');
          return;
        }
        try {
          c.init(set);
        } catch (e) {
          // Un graphique qui tombe ne doit pas emporter les deux autres.
          message(c.hostId, 'Cette figure n a pas pu etre tracee : ' + e.message, 'empty');
          if (window.console) console.error('corridor/' + c.key, e);
        }
      });
      var st = document.getElementById('stat');
      if (st && payload.ratio) {
        st.textContent = payload.ratio.rows.length.toLocaleString('fr-FR')
          + ' valeurs comparables · '
          + payload.ratio.dict.station.length.toLocaleString('fr-FR') + ' stations · '
          + payload.ratio.built_from;
      }
    },

    start: function () { waiting(); watchForOrphan(); },
  };
}());

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { window.CORRIDOR.start(); });
} else {
  window.CORRIDOR.start();
}
