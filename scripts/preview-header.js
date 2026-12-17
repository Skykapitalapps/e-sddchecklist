#!/usr/bin/env node
/* ---------------------------------------------------------------------------
 * Rend l en-tete du tableau de bord en HTML, avec la vraie feuille de style de
 * l application, pour qu on puisse LE REGARDER avant de deployer.
 *
 * Pourquoi: la derniere fois, la page a ete verifiee partout sauf la ou elle
 * tournait vraiment, et une version cassee est partie en production. Un rendu
 * serveur ne prouve pas que tout marche -- les effets ne tournent pas -- mais
 * il montre la mise en page, et c est ce qui est en question ici.
 *
 * Aucun chiffre reel: le perimetre est injecte a la main, et le composant
 * n obtient aucune donnee (axios est remplace par une promesse qui ne se
 * resout jamais). La page ecrite est un fichier de travail, pas un livrable.
 *
 *   node scripts/preview-header.js [sortie.html]
 * ------------------------------------------------------------------------- */
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');
const CLIENT = path.join(ROOT, 'client');
const SRC = path.join(CLIENT, 'src');
const SORTIE = process.argv[2] || path.join(ROOT, 'preview-header.html');

const depuisClient = Module.createRequire(path.join(CLIENT, 'package.json'));
const babel = depuisClient('@babel/core');
const React = depuisClient('react');
const { renderToStaticMarkup } = depuisClient('react-dom/server');

const cache = new Map();
function charger(abs) {
  if (cache.has(abs)) return cache.get(abs);
  const { code: js } = babel.transformSync(fs.readFileSync(abs, 'utf8'), {
    filename: abs,
    presets: [
      [depuisClient.resolve('@babel/preset-env'), { targets: { node: 'current' } }],
      [depuisClient.resolve('@babel/preset-react'), { runtime: 'automatic' }],
    ],
    babelrc: false, configFile: false,
  });
  const mod = { exports: {} };
  cache.set(abs, mod.exports);
  const faux = (spec) => {
    if (spec === 'axios') {
      return { create: () => ({ get: () => new Promise(() => {}), interceptors: { request: { use() {} }, response: { use() {} } } }) };
    }
    if (/\.(css|scss|png|jpe?g|svg|gif|webp)$/i.test(spec)) return {};
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(abs), spec);
      for (const c of [base, base + '.jsx', base + '.js', path.join(base, 'index.jsx'), path.join(base, 'index.js')]) {
        if (fs.existsSync(c) && fs.statSync(c).isFile()) return charger(c);
      }
      throw new Error('introuvable: ' + spec);
    }
    return depuisClient(spec);
  };
  // eslint-disable-next-line no-new-func
  new Function('require', 'module', 'exports', '__filename', '__dirname', js)(
    faux, mod, mod.exports, abs, path.dirname(abs),
  );
  cache.set(abs, mod.exports);
  return mod.exports;
}

const { Btn, C, ICON, Pill } = charger(path.join(SRC, 'components/ui.jsx'));

// L en-tete, recopie dans la meme forme que GlobalDashboard le rend. Il n est
// pas extrait du composant: celui-ci lit son perimetre dans le cadre, qui
// n existe pas ici. Ce fichier sert a REGARDER, pas a prouver.
const GUTTER = 'px-4 sm:px-6 lg:px-8';
const PERIOD_LABEL = { ytd: 'This year to date', r12: 'Rolling 12 months', quarter: 'This quarter', month: 'This month' };

function Entete({ scope, titre }) {
  const h = React.createElement;
  const pastilles = [];
  if (scope.org) pastilles.push(h(Pill, { key: 'o', tone: 'navy', onClear: () => {}, clearLabel: 'x' }, scope.org));
  if (scope.site) pastilles.push(h(Pill, { key: 's', tone: 'blue', onClear: () => {}, clearLabel: 'x' }, scope.site));
  return h('div', { style: { background: C.page }, className: 'pb-6' },
    h('div', { className: 'border-b', style: { background: C.white, borderColor: C.line } },
      h('div', { className: `${GUTTER} py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2` },
        h('span', { className: 'inline-flex items-center gap-1.5 flex-shrink-0', style: { color: C.faint } },
          h('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', className: 'h-3.5 w-3.5' },
            h('path', { d: ICON.funnel })),
          h('span', { className: 'text-[11px] font-medium uppercase tracking-[0.08em]' }, 'Showing')),
        pastilles.length
          ? h('span', { className: 'flex items-center gap-1.5 flex-wrap min-w-0' }, pastilles)
          : h('span', { className: 'text-[13px]', style: { color: C.muted } }, 'every organisation, every site'),
        h(Pill, {
          tone: 'navy', className: 'tabular-nums',
          onClear: scope.period && scope.period !== 'ytd' ? () => {} : null, clearLabel: 'x',
        }, (scope.periodName || PERIOD_LABEL[scope.period] || 'YTD') + (scope.window ? ' · ' + scope.window : '')),
        h('div', { className: 'ml-auto flex items-center gap-2 flex-shrink-0' },
          h(Btn, { icon: ICON.funnel }, 'Change'),
          h(Btn, { tone: 'primary', icon: ICON.download }, 'Export PDF')))),
    h('div', { className: `${GUTTER} pt-6 pb-4 flex flex-wrap items-center justify-between gap-4` },
      h('div', { className: 'flex items-center gap-3 min-w-0' },
        h('div', {
          className: 'flex-shrink-0 rounded-lg',
          style: { width: 42, height: 42, border: `1px solid ${C.line}`, background: C.white },
        }),
        h('div', { className: 'min-w-0' },
          h('h1', { className: 'font-semibold text-[22px] leading-tight tracking-[-0.02em]', style: { color: C.ink } },
            'Hitech Global ESG Dashboard'),
          h('p', { className: 'text-[13px] mt-1', style: { color: C.muted } },
            'Company-wide operational ESG — safety, health, environment, workforce and grievances')))),
    h('div', { className: `${GUTTER}` },
      h('p', { className: 'text-[11px] uppercase tracking-[0.08em]', style: { color: C.faint } }, titre)));
}

const CAS = [
  ['AUCUN FILTRE', { org: '', site: '', period: 'ytd', periodName: 'This year to date', window: 'Jan–Dec 2026' }],
  ['UNE ORGANISATION', { org: 'LCCH', site: '', period: 'ytd', periodName: 'This year to date', window: 'Jan–Dec 2026' }],
  ['ORGANISATION ET CHANTIER', { org: 'LCCH', site: 'Section 1 (whole section)', period: 'ytd', periodName: 'This year to date', window: 'Jan–Dec 2026' }],
  ['TOUT FILTRE, PERIODE COMPRISE', { org: 'SBSH', site: 'Kebbi Yard', period: 'quarter', periodName: 'This quarter', window: 'Oct–Dec 2026' }],
];

const corps = CAS.map(([titre, scope]) =>
  renderToStaticMarkup(React.createElement(Entete, { scope, titre }))).join('\n');

// La feuille compilee par le build. Sans elle, aucune classe Tailwind ne
// s applique et la page ne montrerait rien d utile.
const cssDir = path.join(ROOT, 'public', 'static', 'css');
let css = '';
if (fs.existsSync(cssDir)) {
  const f = fs.readdirSync(cssDir).filter((x) => x.endsWith('.css')).sort();
  if (f.length) css = fs.readFileSync(path.join(cssDir, f[0]), 'utf8');
}
if (!css) { console.error('Feuille de style introuvable: lancer `npm run build` dans client/ d abord.'); process.exit(1); }

fs.writeFileSync(SORTIE, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Header preview</title>
<style>${css}</style>
<style>body{margin:0;background:${C.page}} .sep{height:28px}</style>
</head><body>${corps}</body></html>`);
console.log('ecrit: ' + SORTIE);
