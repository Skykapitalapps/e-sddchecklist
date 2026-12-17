/* Operational ESG dashboard: the drawings for the Section report.
 *
 * Three primitives, in hand-written SVG, for the one document that prints a
 * single section. They are deliberately not the dashboard's charts: those are
 * d3, they size themselves to whatever box they land in, they animate, and
 * they carry a tooltip that a sheet of paper cannot show. These draw once, at
 * a size given in pixels, and are inert from then on.
 *
 * Every rule the Section report lives by holds here too.
 *
 *   - A missing value is a break in the drawing and an em dash in the text. It
 *     is never a bar of length zero. "Nobody reported" and "nothing happened"
 *     are two different statements, and a drawing that merges them is worse
 *     than no drawing, because a shape is read faster than a footnote.
 *   - Nothing in this file reads a dataset. The caller passes figures it has
 *     already narrowed to the section's yards, so there is no path by which a
 *     company total could get onto the page through a chart.
 *   - Counts only. The register behind these figures carries names, phone
 *     numbers, addresses and dates of birth. None of that has a shape here.
 *
 * Built for paper first:
 *   - Every <svg> gets a width and a height in px, on the element and in its
 *     style. A viewBox with width:100% prints at whatever the print layout
 *     resolves the container to, which is routinely nothing at all.
 *   - Colour is SVG paint, not CSS background: a browser drops background
 *     colour when it prints unless told otherwise, but it has always painted
 *     a <rect fill>.
 *   - No animation, no hover, no script at render time. What sits in the DOM
 *     when the print dialog opens is exactly what comes out of the printer.
 *
 * Text is set with textContent on created nodes and never by building markup,
 * so a yard called "Smith & Sons <North>" survives the drawing intact.
 */
(function () {
  const SK = (window.SK = window.SK || {});

  const NS = 'http://www.w3.org/2000/svg';
  const DASH = '\u2014';   // em dash: the report's one mark for "no value"
  const ELL = '\u2026';    // horizontal ellipsis, for a label that was cut

  /* ------------------------------------------------------------- palette
     The dashboard is navy on sand. For a series of several categories the
     ramp below walks the LIGHTNESS of the navy and leaves its hue and its
     saturation exactly where they are: hsl(218, 45.5%, L) for L from 15% to
     79%, with #152238 as its first step.

     It varies in lightness, and not in hue, for two reasons that are both
     about the reader rather than the screen:

       - This document is printed, and by the time it reaches a lender it has
         often been through a mono printer. Seven hues collapse into three or
         four greys; these seven steps land on 39, 59, 80, 104, 131, 161 and
         192 of a 0-255 grey scale, 20 to 30 levels apart the whole way up,
         and every one of them is clear of the sand the page is printed on
         (243) and of the hairlines (221).
       - A reader with any of the three common colour blindnesses loses the
         hue difference and keeps the lightness difference, so the ordering
         they see is the ordering everyone else sees.

     Keep them in order from dark to pale: shades() below reads the index as a
     position on that scale. */
  const RAMP = ['#152238', '#23385d', '#314f82', '#4068ab', '#5f85c3', '#88a4d3', '#b1c3e2'];

  /* What to write ON a segment of that ramp. White holds at least 5:1 against
     the first four steps and falls away after that, so the pale end takes the
     navy instead. */
  const RAMP_INK = ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#152238', '#152238', '#152238'];

  const NAVY = '#152238';   // --sk-navy, the one hue
  /* La seule couleur de ce fichier qui ne soit pas le navy, et elle ne
     porte JAMAIS une information a elle seule. En monochrome elle tombe a
     77 sur 255 contre 33 pour le navy: les deux sont sombres et personne
     ne les distinguera sur une photocopie. Ce qui distingue un releve hors
     limite, c est que son trait sort de la bande, qu il est dessine plus
     haut que les autres, et que le verdict est ecrit en toutes lettres a
     droite. Le rouge ne fait que confirmer, a l ecran et en couleur. */
  const ALERT = '#b42318';
  const LINE = '#ebdcc0';   // --sk-line, the hairlines
  const MUTED = '#74777c';  // the grey the report's small print already uses
  const REST = RAMP[5];     // the aggregated tail: paler, still solid on paper

  /* ------------------------------------------------------------ geometry
     A4 portrait with the SMR report's margins (12mm 10mm) leaves 190mm of
     usable width, and a browser lays print out at 96dpi, so that is 718px.
     640 is the default, which sits inside it with room to spare; 700 (185mm)
     is the ceiling, because past the margin the printer scales the sheet and
     every size in this file stops meaning what it says. */
  const W_MIN = 240;
  const W_MAX = 700;
  const W_DEF = 640;
  const W_TREND = 320;
  // Short on purpose. The line is drawn from zero, so a series that sits well
  // above zero leaves the lower half of the box empty -- which is the honest
  // picture, a 6% rise is a 6% rise, but a tall box turns that honesty into a
  // hole in the page. Keep the box small and it reads as the aside it is.
  const H_TREND = 124;

  const FONT = 'var(--font-anthropic-sans), "Segoe UI", system-ui, sans-serif';
  const F_TEXT = 10.5;     // labels and values
  const F_SMALL = 9.5;     // shares, axis labels

  const ROW_H = 21;        // one bar and the air around it
  const BAR_H = 13;

  /* --------------------------------------------------------------- nodes */
  const node = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
    return n;
  };

  const txt = (str, x, y, o) => {
    const opt = o || {};
    const t = node('text', {
      x: round1(x),
      y: round1(y),
      'font-size': opt.size || F_TEXT,
      'font-weight': opt.weight || 400,
      'text-anchor': opt.anchor || 'start',
      fill: opt.fill || NAVY,
    });
    // Tabular figures only where figures are stacked in a column: it is what
    // makes a column of counts line up on the printed page.
    if (opt.tabular) t.setAttribute('style', 'font-variant-numeric:tabular-nums');
    t.textContent = str;
    return t;
  };

  const frame = (w, h, name) => {
    const svg = node('svg', {
      class: 'sk-secchart',
      viewBox: '0 0 ' + w + ' ' + h,
      width: w,
      height: h,
      role: 'img',
    });
    svg.setAttribute('style', 'display:block;width:' + w + 'px;height:' + h + 'px;'
      + 'font-family:' + FONT + ';');
    if (name) svg.setAttribute('aria-label', String(name));
    return svg;
  };

  const round1 = (n) => Math.round(n * 10) / 10;

  /* ------------------------------------------------------------ measuring
     None of these charts is in the document while it is being drawn, so
     getComputedTextLength has nobody to ask and the width of a label has to
     be estimated. The factors are fractions of the font size for the
     Inter/Segoe stack above, and they run a shade wide on purpose: a label
     cut one character early looks deliberate, one cut one character late
     collides with the bar next to it. */
  const NARROW = 'ijltfrI.,:;\'`|!()[]{} ';
  const WIDE = 'mwMW@%';
  const charW = (c) => {
    if (NARROW.indexOf(c) >= 0) return 0.34;
    if (WIDE.indexOf(c) >= 0) return 0.92;
    if (c >= 'A' && c <= 'Z') return 0.68;
    return 0.56;
  };
  const textW = (str, size) => {
    let u = 0;
    for (let i = 0; i < str.length; i += 1) u += charW(str.charAt(i));
    return u * size;
  };

  /* Cut a label down to the room it has. A cut at a word boundary reads as a
     shortened name; a cut inside a word reads as a typo. So whole words win,
     unless keeping only whole words would throw away more than half of what
     would have fitted -- one very long word has no boundary to use, and there
     the character cut is the lesser evil. */
  const fit = (str, room, size) => {
    const s = (str === null || str === undefined) ? '' : String(str);
    if (!s || room <= 0) return '';
    if (textW(s, size) <= room) return s;
    const budget = room - textW(ELL, size);
    if (budget <= 0) return '';
    const words = s.split(/\s+/);
    let keep = '';
    for (let i = 0; i < words.length; i += 1) {
      const next = keep ? keep + ' ' + words[i] : words[i];
      if (textW(next, size) > budget) break;
      keep = next;
    }
    if (keep && textW(keep, size) >= budget * 0.55) return keep + ELL;
    let cut = s;
    while (cut && textW(cut, size) > budget) cut = cut.slice(0, -1);
    cut = cut.replace(/\s+$/, '');
    return cut ? cut + ELL : '';
  };

  /* ------------------------------------------------------------- figures
     val() is the gate every number passes through. Absent stays absent: null,
     undefined and the empty string come back as null and are drawn as a gap,
     never as zero. A real zero is a number and comes back as 0. */
  const val = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = +v;
    return isFinite(n) ? n : null;
  };

  const fmtv = (v, unit) => {
    if (v === null) return DASH;
    const s = SK.format(v, Number.isInteger(v) ? 'int' : 'd1');
    return unit ? s + ' ' + unit : s;
  };

  const share = (v, total) => {
    if (v === null || !(total > 0)) return DASH;
    return SK.format(v / total * 100, 'pct1');
  };

  const clamp = (v, def, lo, hi) => {
    const n = Math.round(+v);
    if (!isFinite(n) || n <= 0) return def;
    return Math.max(lo, Math.min(hi, n));
  };

  /* Pick n steps spread across the whole ramp, so two categories take the
     darkest and the palest and four take every other step. The gap between
     neighbouring greys is then as wide as the ramp allows, which is what the
     printed page needs. */
  const shades = (n) => {
    const out = [];
    if (n <= 1) return [0];
    for (let i = 0; i < n; i += 1) out.push(Math.round(i * (RAMP.length - 1) / (n - 1)));
    return out;
  };

  /* Keep the first (limit - 1) entries and roll the rest into one labelled
     bar, so the reader is told the list was cut rather than left to assume it
     was the whole thing.
     The rolled figure is a sum of the values that exist, and null when none
     of them do: adding up a tail of silent yards to 0 would report silence as
     an absence of people. */
  const roll = (items, limit, restLabel) => {
    if (items.length <= limit) return items.slice();
    const head = items.slice(0, Math.max(0, limit - 1));
    const tail = items.slice(Math.max(0, limit - 1));
    const seen = tail.filter((r) => val(r.headcount) !== null);
    head.push({
      name: tail.length + ' ' + (restLabel || 'others'),
      headcount: seen.length ? seen.reduce((a, r) => a + val(r.headcount), 0) : null,
      rest: true,
    });
    return head;
  };

  /* ================================================================ bars
     Ranked horizontal bars: one row per category, label left, value right,
     share after it when a denominator was given.

     bars({items, total, width, max, unit, restLabel, label})
       items      [{name, headcount}], already sorted, largest first
       total      the denominator for the share, or null for no share column
       width      px, default 640
       max        most bars to draw, default 10; past that the tail is rolled
                  into one paler bar carrying an exact sum
       unit       written after each value
       restLabel  what to call the rolled bar, default "others"
       label      accessible name for the whole drawing

     Every bar is navy and only the rolled one is pale. A ramp down the ranks
     would be a second encoding of an order the lengths already carry, and it
     would put the smallest categories in the faintest ink, which is exactly
     backwards on paper. The ramp belongs to split(), where categories share
     one bar and have nothing else to tell them apart. */
  const bars = (opts) => {
    const o = opts || {};
    const w = clamp(o.width, W_DEF, W_MIN, W_MAX);
    const src = Array.isArray(o.items) ? o.items : [];
    // An empty drawing is an empty drawing, not a thrown error: a section
    // whose register holds no breakdown still has to print.
    if (!src.length) return frame(w, 0, o.label);

    const limit = (isFinite(+o.max) && +o.max >= 1) ? Math.floor(+o.max) : 10;
    const total = val(o.total);
    const rows = roll(src, limit, o.restLabel).map((r) => {
      const v = val(r.headcount);
      return {
        name: (r.name === null || r.name === undefined) ? DASH : String(r.name),
        v,
        rest: !!r.rest,
        value: fmtv(v, o.unit),
        share: total === null ? '' : share(v, total),
      };
    });

    const wide = (key, size) => Math.ceil(rows.reduce((m, r) => Math.max(m, textW(r[key], size)), 0));
    const valueW = wide('value', F_TEXT) + 10;
    const shareW = total === null ? 0 : wide('share', F_SMALL) + 12;
    let labelW = Math.round(Math.min(240, Math.max(110, w * 0.34)));
    let trackW = w - labelW - 24 - valueW - shareW;
    // On a narrow chart the bars matter more than the full spelling of a
    // trade, so the label column gives ground first.
    if (trackW < 60) {
      labelW = Math.max(56, labelW - (60 - trackW));
      trackW = Math.max(20, w - labelW - 24 - valueW - shareW);
    }
    const trackX = labelW + 12;

    const padT = 7;
    const padB = 5;
    const h = padT + rows.length * ROW_H + padB;
    const svg = frame(w, h, o.label);

    // Scaled on the longest bar drawn, the rolled one included: a tail of
    // small categories can outweigh the head of the list, and a bar running
    // past its neighbours' track would be a drawing fault, not a figure.
    const top = rows.reduce((m, r) => ((r.v !== null && r.v > m) ? r.v : m), 0);
    const span = top > 0 ? top : 1;

    // One hairline at the foot of the bars instead of a track behind each of
    // them: a full-width track reads as a denominator, and the only
    // denominator this chart has is the one in the share column.
    svg.appendChild(node('line', {
      x1: trackX + 0.5, y1: padT + 1, x2: trackX + 0.5, y2: h - padB - 1,
      stroke: LINE, 'stroke-width': 1,
    }));

    rows.forEach((r, i) => {
      const mid = padT + i * ROW_H + ROW_H / 2;
      const base = mid + 3.6;          // baseline of text centred on the bar
      svg.appendChild(txt(fit(r.name, labelW - 4, F_TEXT), 0, base, {
        fill: r.rest ? MUTED : NAVY,
      }));
      // No value, no bar. The em dash in the value column carries the
      // difference between a category nobody counted and one counted at zero.
      if (r.v !== null && r.v > 0) {
        svg.appendChild(node('rect', {
          x: trackX + 1,
          y: round1(mid - BAR_H / 2),
          width: Math.max(1, Math.round(r.v / span * trackW)),
          height: BAR_H,
          rx: 1.5,
          fill: r.rest ? REST : NAVY,
        }));
      }
      svg.appendChild(txt(r.value, w - shareW - 2, base, {
        anchor: 'end', weight: 600, tabular: true,
      }));
      if (total !== null) {
        svg.appendChild(txt(r.share, w - 1, base, {
          size: F_SMALL, anchor: 'end', fill: MUTED, tabular: true,
        }));
      }
    });

    return svg;
  };

  /* =============================================================== trend
     A short line over a handful of readings, with the figure written above
     each one.

     trend({points, width, height, unit, label})
       points  [{label, value}] in chronological order; value may be null
       width   px, default 320
       height  px, default 124
       unit    written after each value

     A null reading gets no dot and breaks the line: the eye must not be
     allowed to join two months that were never joined. Fewer than two
     readings in a row leaves the dots standing on their own, which is the
     honest picture of a series with one figure in it. */
  const trend = (opts) => {
    const o = opts || {};
    const w = clamp(o.width, W_TREND, W_MIN, W_MAX);
    const src = Array.isArray(o.points) ? o.points : [];
    if (!src.length) return frame(w, 0, o.label);
    const h = clamp(o.height, H_TREND, 90, 420);

    const marks = src.map((p) => {
      const v = val(p.value);
      return {
        name: (p.label === null || p.label === undefined) ? '' : String(p.label),
        v,
        text: fmtv(v, o.unit),
      };
    });
    const seen = marks.filter((m) => m.v !== null).map((m) => m.v);

    const padT = 20;                      // room for the value above the top dot
    const footer = 26;                    // room for the reading's own label
    const floor = h - footer;
    const plotH = Math.max(10, floor - padT);
    // Zero stays on the scale, so a dip reads as a dip and not as a collapse;
    // a negative reading (a net movement, say) pulls the floor down with it.
    const lo = seen.length ? Math.min(0, Math.min.apply(null, seen)) : 0;
    const hi = seen.length ? Math.max.apply(null, seen) : 1;
    const range = (hi - lo) > 0 ? (hi - lo) : 1;
    const yOf = (v) => floor - (v - lo) / range * plotH;

    const widest = marks.reduce((m, p) => Math.max(m, textW(p.text, F_SMALL), textW(p.name, F_SMALL)), 0);
    const inset = Math.min(Math.max(16, Math.ceil(widest / 2) + 2), Math.floor(w / 3));
    const step = marks.length > 1 ? (w - inset * 2) / (marks.length - 1) : 0;
    const xOf = (i) => (marks.length > 1 ? inset + i * step : w / 2);

    const svg = frame(w, h, o.label);

    // The zero line, drawn where zero actually falls.
    const zero = round1(yOf(0)) + 0.5;
    svg.appendChild(node('line', {
      x1: Math.max(0, inset - 8), y1: zero, x2: Math.min(w, w - inset + 8), y2: zero,
      stroke: LINE, 'stroke-width': 1,
    }));

    // The line itself, in segments: a null ends one segment and the next
    // starts after it.
    let seg = [];
    const flush = () => {
      if (seg.length > 1) {
        svg.appendChild(node('polyline', {
          points: seg.map((p) => p[0] + ',' + p[1]).join(' '),
          fill: 'none',
          stroke: NAVY,
          'stroke-width': 1.6,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        }));
      }
      seg = [];
    };
    marks.forEach((m, i) => {
      if (m.v === null) { flush(); return; }
      seg.push([round1(xOf(i)), round1(yOf(m.v))]);
    });
    flush();

    // With more readings than the width can carry, every figure would overlap
    // its neighbour and the reader would lose all of them, so past that point
    // only the first, the last and the highest keep their figure. The dots
    // themselves, and the line, are all still there.
    const vw = marks.reduce((m, p) => Math.max(m, textW(p.text, F_SMALL)), 0);
    const crowded = marks.length > 2 && step < vw + 6;
    let peak = -1;
    marks.forEach((m, i) => { if (m.v !== null && (peak < 0 || m.v > marks[peak].v)) peak = i; });

    marks.forEach((m, i) => {
      const x = round1(xOf(i));
      if (m.v === null) {
        // Nothing was filed for this reading: no dot, a break in the line
        // above, and a dotted column carrying an em dash at its head, up in
        // the band where the figures are written.
        // The mark deliberately keeps away from the zero line. A dash sitting
        // down there is a dash at the height of a very small number, and the
        // one thing this chart may never do is let a return nobody filed be
        // read as a quiet month.
        svg.appendChild(node('line', {
          x1: x, y1: padT, x2: x, y2: zero - 1,
          stroke: LINE, 'stroke-width': 1, 'stroke-dasharray': '2 3',
        }));
        svg.appendChild(txt(DASH, x, padT - 7, {
          size: F_SMALL, anchor: 'middle', fill: MUTED,
        }));
      } else {
        const y = round1(yOf(m.v));
        svg.appendChild(node('circle', { cx: x, cy: y, r: 3, fill: NAVY }));
        if (!crowded || i === 0 || i === marks.length - 1 || i === peak) {
          svg.appendChild(txt(m.text, x, y - 7, {
            size: F_SMALL, anchor: 'middle', weight: 600, tabular: true,
          }));
        }
      }
      if (m.name) {
        svg.appendChild(txt(fit(m.name, step || w / 2, F_SMALL), x, h - 8, {
          size: F_SMALL, anchor: 'middle', fill: MUTED,
        }));
      }
    });

    return svg;
  };

  /* =============================================================== split
     One stacked bar for two to four categories, with a legend under it.

     split({items, total, width, height, restLabel, label})
       items   [{name, headcount}], two to four of them; past four the first
               three are kept and the rest rolled into one entry
       total   the denominator for the shares; the sum of the entries when it
               is not given
       width   px, default 640
       height  px; a taller one is honoured, a shorter one is not -- a legend
               clipped off the foot of the bar is worse than a chart a line
               taller

     When the entries do not add up to the total, the bar is drawn against the
     total and the shortfall is left as open space inside the outline. That
     gap is a fact about the register: somebody in the section is not
     classified. Filling the bar to the sum would hide it. */
  const split = (opts) => {
    const o = opts || {};
    const w = clamp(o.width, W_DEF, W_MIN, W_MAX);
    const src = Array.isArray(o.items) ? o.items : [];
    if (!src.length) return frame(w, 0, o.label);

    const items = roll(src, 4, o.restLabel);
    const tone = shades(items.length);
    const given = val(o.total);
    const parts = items.map((r, i) => ({
      name: (r.name === null || r.name === undefined) ? DASH : String(r.name),
      v: val(r.headcount),
      rest: !!r.rest,
      fill: RAMP[tone[i]],
      ink: RAMP_INK[tone[i]],
    }));
    const sum = parts.reduce((a, p) => a + (p.v === null ? 0 : p.v), 0);
    const total = given === null ? sum : given;
    const denom = total > sum ? total : sum;

    parts.forEach((p) => {
      p.value = fmtv(p.v, o.unit);
      p.share = share(p.v, total);
    });

    const barH = 26;
    const gap = 12;
    const rowH = 15;
    const natural = barH + gap + parts.length * rowH + 4;
    const h = (isFinite(+o.height) && +o.height > natural) ? Math.round(+o.height) : natural;
    const svg = frame(w, h, o.label);

    // Half a pixel in from each edge, so the hairline around the bar sits
    // inside the drawing instead of being shaved off by its own boundary.
    const barW = w - 1;
    let acc = 0;
    parts.forEach((p) => {
      if (p.v === null || p.v <= 0 || !(denom > 0)) return;
      const x0 = Math.round(acc / denom * barW);
      const x1 = Math.round((acc + p.v) / denom * barW);
      const segW = Math.max(1, x1 - x0);
      svg.appendChild(node('rect', {
        x: x0 + 0.5, y: 0.5, width: segW, height: barH - 1,
        fill: p.fill, stroke: NAVY, 'stroke-width': 0.6,
      }));
      // The share goes inside its own segment when the segment can hold it,
      // in whichever ink stays legible on that step of the ramp.
      if (segW >= textW(p.share, F_SMALL) + 12) {
        svg.appendChild(txt(p.share, x0 + segW / 2, barH / 2 + 3.4, {
          size: F_SMALL, anchor: 'middle', weight: 600, fill: p.ink, tabular: true,
        }));
      }
      acc += p.v;
    });
    svg.appendChild(node('rect', {
      x: 0.5, y: 0.5, width: barW, height: barH - 1,
      fill: 'none', stroke: LINE, 'stroke-width': 1,
    }));

    const valueW = Math.ceil(parts.reduce((m, p) => Math.max(m, textW(p.value, F_TEXT)), 0)) + 10;
    const shareW = Math.ceil(parts.reduce((m, p) => Math.max(m, textW(p.share, F_SMALL)), 0)) + 12;
    const nameW = Math.max(40, w - 16 - valueW - shareW);
    parts.forEach((p, i) => {
      const y = barH + gap + i * rowH;
      svg.appendChild(node('rect', {
        x: 0.5, y: y + 2.5, width: 9, height: 9, rx: 2,
        fill: p.fill, stroke: NAVY, 'stroke-width': 0.6,
      }));
      const base = y + 11;
      svg.appendChild(txt(fit(p.name, nameW, F_TEXT), 15, base, {
        fill: p.rest ? MUTED : NAVY,
      }));
      svg.appendChild(txt(p.value, w - shareW - 2, base, {
        anchor: 'end', weight: 600, tabular: true,
      }));
      svg.appendChild(txt(p.share, w - 1, base, {
        size: F_SMALL, anchor: 'end', fill: MUTED, tabular: true,
      }));
    });

    return svg;
  };

  /* =============================================================== gauge
     Un releve, face a la limite qui s applique a lui.

     gauge({items, width, label})
       items  [{name, note, value, unit, min, max}]
       width  px, 640 par defaut

     Chaque ligne porte SA PROPRE echelle. Un empoussierage en ug/m3 et un
     oxygene dissous en mg/L ne partagent que la page: les mettre sur une
     echelle commune ferait d un depassement grave un trait minuscule a
     cote d une grandeur sans rapport.

     La bande autorisee est une plage pale, le releve un trait plein. Un
     releve hors limite se voit donc a ce que son trait sort de la bande,
     et pas a sa couleur: une figure qui ne tiendrait que par la couleur ne
     survit pas a l imprimante monochrome par laquelle ce document passe.
     Le trait hors limite est en plus dessine plus haut que les autres.

     Un releve sans aucune borne n est PAS dessine. Il n y a rien a quoi le
     comparer, et un trait seul sur un rail vide invite le lecteur a lui
     inventer une limite. Le tableau du bloc le porte, nomme comme tel. */
  const gauge = (opts) => {
    const o = opts || {};
    const w = clamp(o.width, W_DEF, W_MIN, W_MAX);
    const given = (o.items || []).filter((r) => r && r.value !== null && r.value !== undefined);
    const items = given.filter((r) => (r.min !== null && r.min !== undefined)
      || (r.max !== null && r.max !== undefined));
    if (!items.length) return null;

    const rows = items.map((r) => {
      const v = +r.value;
      const lo = (r.min === null || r.min === undefined) ? null : +r.min;
      const hi = (r.max === null || r.max === undefined) ? null : +r.max;
      const out = (hi !== null && v > hi) ? 'over' : ((lo !== null && v < lo) ? 'under' : null);
      // L etendue mesuree a l ESIA avant travaux. Facultative: une ligne sans
      // reference se dessine exactement comme avant. L appelant ne la passe
      // PAS quand la garde d unite a refuse la comparaison, sinon le crochet
      // partirait hors echelle et viendrait se coller au bout du rail, ou il
      // se lirait comme une reference qui vaut le plafond.
      const rlo = (r.refMin === null || r.refMin === undefined) ? null : +r.refMin;
      const rhi = (r.refMax === null || r.refMax === undefined) ? null : +r.refMax;
      const aRef = rlo !== null && rhi !== null;
      // La POSITION par rapport a cette etendue, pas le jugement: au releve
      // individuel on n ecrit pas mieux/pire. La reference d une station n est
      // qu un nombre, sans tolerance, donc le moindre ecart basculerait un
      // verdict et on afficherait du bruit presente comme un constat.
      const pos = !aRef ? null : (v > rhi ? 'above ESIA' : v < rlo ? 'below ESIA' : 'as ESIA');
      const base = out === 'over' ? 'above the ceiling'
        : (out === 'under' ? 'below the floor' : 'within limit');
      return {
        name: String((r.name === null || r.name === undefined) ? '' : r.name),
        note: r.note ? String(r.note) : '',
        v: v, lo: lo, hi: hi, out: out, rlo: rlo, rhi: rhi,
        value: fmtv(v, r.unit || o.unit),
        verdict: pos ? base + ', ' + pos : base,
      };
    });

    const wide = (pick, size) => Math.ceil(rows.reduce((m, r) => Math.max(m, textW(pick(r), size)), 0));
    const labelW = Math.min(Math.round(w * 0.30),
      Math.max(70, Math.max(wide((r) => r.name, F_TEXT), wide((r) => r.note, F_SMALL)) + 6));
    const valueW = wide((r) => r.value, F_TEXT) + 10;
    const verdictW = wide((r) => r.verdict, F_SMALL) + 6;
    const trackX = labelW + 6;
    const trackW = Math.max(60, w - labelW - valueW - verdictW - 18);

    // Plus haut que ROW_H: la station tient sur une deuxieme ligne sous le
    // parametre, parce que deux stations peuvent mesurer le meme parametre
    // et que la figure serait illisible sans dire laquelle.
    const H = 27;
    const padT = 5;
    const padB = 5;
    const h = padT + rows.length * H + padB;
    const svg = frame(w, h, o.label);

    rows.forEach((r, i) => {
      const top = padT + i * H;
      const mid = top + H / 2;
      const base = mid + 3.6;

      // L echelle de CETTE ligne. Le plafond laisse un cinquieme de marge
      // au-dela de la plus grande valeur en jeu, pour qu un depassement ne
      // se dessine jamais colle au bord du rail.
      const marks = [r.v, r.lo, r.hi, r.rlo, r.rhi].filter((x) => x !== null);
      const ceiling = (Math.max.apply(null, marks) * 1.2) || 1;
      const px = (x) => trackX + (Math.max(0, Math.min(x, ceiling)) / ceiling) * trackW;

      if (r.note) {
        svg.appendChild(txt(fit(r.name, labelW - 4, F_TEXT), 0, mid - 1, {}));
        svg.appendChild(txt(fit(r.note, labelW - 4, F_SMALL), 0, mid + 9.5,
          { size: F_SMALL, fill: MUTED }));
      } else {
        svg.appendChild(txt(fit(r.name, labelW - 4, F_TEXT), 0, base, {}));
      }

      svg.appendChild(node('line', {
        x1: round1(trackX), y1: round1(mid), x2: round1(trackX + trackW), y2: round1(mid),
        stroke: LINE, 'stroke-width': 1,
      }));

      // La bande autorisee. Une borne absente ouvre la bande jusqu au bout
      // du rail de ce cote: un parametre qui n a qu un plafond est permis
      // partout en dessous, et dessiner une borne basse serait l inventer.
      const from = r.lo !== null ? px(r.lo) : trackX;
      const to = r.hi !== null ? px(r.hi) : trackX + trackW;
      svg.appendChild(node('rect', {
        x: round1(from), y: round1(mid - 5),
        width: Math.max(1, round1(to - from)), height: 10,
        rx: 1.5, fill: RAMP[6],
      }));

      // L etendue ESIA: un crochet FILAIRE au-dessus du rail -- deux petits
      // traits verticaux relies par un cheveu. Filaire et non rempli, parce
      // qu un rectangle plein se lirait comme une seconde borne reglementaire,
      // ce que la ligne de base n est pas: c est l etat ou on a trouve les
      // lieux, pas une regle a respecter.
      if (r.rlo !== null && r.rhi !== null) {
        const a = px(r.rlo);
        const b = px(r.rhi);
        const yc = mid - 9.5;
        svg.appendChild(node('line', {
          x1: round1(a), y1: round1(yc), x2: round1(b), y2: round1(yc),
          stroke: MUTED, 'stroke-width': 0.8,
        }));
        [a, b].forEach((x) => svg.appendChild(node('line', {
          x1: round1(x), y1: round1(yc), x2: round1(x), y2: round1(yc + 3.5),
          stroke: MUTED, 'stroke-width': 0.8,
        })));
      }

      const tall = r.out ? 21 : 16;
      svg.appendChild(node('rect', {
        x: round1(px(r.v) - 1.5), y: round1(mid - tall / 2), width: 3, height: tall,
        rx: 1, fill: r.out ? ALERT : NAVY,
      }));

      svg.appendChild(txt(r.value, w - verdictW - 4, base,
        { anchor: 'end', weight: 600, tabular: true }));
      svg.appendChild(txt(r.verdict, w - 1, base,
        { size: F_SMALL, anchor: 'end', fill: r.out ? ALERT : MUTED }));
    });

    return svg;
  };

  SK.secChart = { bars, trend, split, gauge };
})();
