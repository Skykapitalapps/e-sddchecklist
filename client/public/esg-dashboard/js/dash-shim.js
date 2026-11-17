/* Skykapital ESG dashboard: minimal runtime.
   The page was built on a dashboard runtime that provides a global `dash` object. This file provides the same small API
   so the dashboard runs as a plain web page:
     dash.calc(id, {inputs, fn})   declare a calculation over datasets or other calculations
     dash.data(id)                 {status, data} of a dataset (window.SK_DATA) or a calculation
     dash.draw(name, fn)           register a drawing for every element with data-draw="name"; dash.draw(name) redraws them
     dash.onData(fn)               run fn whenever data or a filter changes
     dash.params() / setParams()   filters: org, site, period (ytd | r12 | quarter | month)
     dash.resetParams(), dash.setLink(id), dash.colors, dash.start()
   Data: window.SK_DATA = { erp_site_month: [...], erp_sites: [...], ... } (see data/sample-data.js and README.md). */
(function () {
  const calcs = {};
  const draws = {};
  const onDataFns = [];
  const DEFAULTS = { org: '', site: '', period: 'ytd' };
  let params = { ...DEFAULTS };
  let cache = {};
  const root = () => document.getElementById('dash-root') || document.body;
  const sources = () => window.SK_DATA || {};

  const compute = (id, path) => {
    if (Object.prototype.hasOwnProperty.call(cache, id)) return cache[id];
    const src = sources();
    if (Object.prototype.hasOwnProperty.call(src, id)) return src[id];
    const c = calcs[id];
    if (!c) throw new Error('Unknown source "' + id + '"');
    if (path.includes(id)) throw new Error('Circular calculation: ' + path.concat(id).join(' > '));
    const args = (c.inputs || []).map((input) => compute(input, path.concat(id)));
    cache[id] = c.fn(...args);
    return cache[id];
  };

  const runDrawing = (el) => {
    const fn = draws[el.dataset.draw];
    if (!fn || el.closest('[hidden]')) return;
    try { fn(el); } catch (e) { console.error('Drawing "' + el.dataset.draw + '" failed:', e); }
  };
  const runAll = (scope) => (scope || root()).querySelectorAll('[data-draw]').forEach(runDrawing);
  const refresh = () => {
    cache = {};
    onDataFns.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    runAll();
  };

  window.dash = {
    colors: ['#3a54d0', '#d5544b', '#60b586', '#e3a13c', '#7656d6', '#2e9a92', '#d14d8a', '#8b4a1c'],
    calc(id, def) { calcs[id] = def; },
    data(id) {
      const src = sources();
      if (!Object.prototype.hasOwnProperty.call(src, id) && !calcs[id]) return { status: 'missing', data: null };
      try { return { status: 'ok', data: compute(id, []) }; } catch (e) { console.error(e); return { status: 'error', data: null, error: String(e) }; }
    },
    draw(name, fn) {
      if (fn) { draws[name] = typeof fn === 'function' ? fn : fn.update || fn.mount; return; }
      root().querySelectorAll('[data-draw="' + name + '"]').forEach(runDrawing);
    },
    onData(fn) { onDataFns.push(fn); },
    params() { return { ...params }; },
    setParams(p) {
      Object.keys(p).forEach((k) => { params[k] = p[k] === null || p[k] === undefined ? (k in DEFAULTS ? DEFAULTS[k] : '') : p[k]; });
      refresh();
    },
    resetParams() { params = { ...DEFAULTS }; refresh(); },
    setLink(id) { try { history.replaceState(null, '', '#' + encodeURIComponent(id)); } catch (e) { /* some browsers refuse on file:// */ } },
    start() {
      // Draw what a tab reveals, and redraw the charts when the window width changes.
      new MutationObserver((records) => records.forEach((r) => { if (r.attributeName === 'hidden' && !r.target.hidden) runAll(r.target); }))
        .observe(root(), { attributes: true, attributeFilter: ['hidden'], subtree: true });
      let width = window.innerWidth, timer = null;
      window.addEventListener('resize', () => {
        clearTimeout(timer);
        timer = setTimeout(() => { if (window.innerWidth !== width) { width = window.innerWidth; runAll(); } }, 150);
      });
      refresh();
    },
  };
})();
