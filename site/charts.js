/* Small dependency-free SVG chart helpers: lines (with stacked panels), columns
   (single or stacked), heatmap, diverging bars. Every chart has a hover/keyboard
   readout; labels are always inserted with textContent. */
const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';

  function s(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) {
      if (k === 'style') Object.assign(e.style, attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function h(tag, attrs, parent, text) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === 'style') Object.assign(e.style, attrs[k]);
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  let measureCtx;
  function textW(str, px = 12, weight = 400) {
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = `${weight} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    return measureCtx.measureText(str).width;
  }

  // ---------------------------------------------------------- tooltip
  let tipEl;
  function showTip(cx, cy, title, rows, note) {
    if (!tipEl) tipEl = h('div', { class: 'tip', role: 'status' }, document.body);
    tipEl.replaceChildren();
    h('div', { class: 'tip-title' }, tipEl, title);
    for (const r of rows) {
      const row = h('div', { class: 'tip-row' }, tipEl);
      if (r.color) h('span', { class: 'tip-key', style: { background: r.color } }, row);
      h('strong', {}, row, r.value);
      h('span', { class: 'tip-name' }, row, r.name);
    }
    if (note) h('div', { class: 'tip-note' }, tipEl, note);
    tipEl.hidden = false;
    const pad = 10, box = tipEl.getBoundingClientRect();
    let x = cx + 14, y = cy - box.height - 12;
    if (x + box.width > innerWidth - pad) x = cx - box.width - 14;
    if (x < pad) x = pad;
    if (y < pad) y = cy + 18;
    tipEl.style.left = x + 'px';
    tipEl.style.top = y + 'px';
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  // ---------------------------------------------------------- scales
  function niceTicks(max, n = 4) {
    if (!(max > 0)) return [0, 1];
    const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    const out = [];
    for (let v = 0; v < max + step * 0.999; v += step) out.push(+v.toFixed(8));
    return out;
  }

  /* Pointer + keyboard readout over a set of positions.
     grid: {cols, rows} (rows = 1 for charts indexed along x only)
     locate(px, py) -> [col, row]; show(col, row) -> {x, y, title, rows, note} in svg coords */
  function readout(svg, grid, locate, show, clear) {
    let cur = null;
    const present = (col, row, cx, cy) => {
      cur = [col, row];
      const r = show(col, row);
      if (!r) { hideTip(); return; }
      const box = svg.getBoundingClientRect();
      showTip(cx ?? box.left + r.x, cy ?? box.top + r.y, r.title, r.rows, r.note);
    };
    svg.addEventListener('pointermove', (e) => {
      const box = svg.getBoundingClientRect();
      const hit = locate(e.clientX - box.left, e.clientY - box.top);
      if (!hit) { clear(); hideTip(); cur = null; return; }
      present(hit[0], hit[1], e.clientX, e.clientY);
    });
    svg.addEventListener('pointerleave', () => { clear(); hideTip(); cur = null; });
    svg.addEventListener('blur', () => { clear(); hideTip(); cur = null; });
    svg.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (e.key === 'Escape') { clear(); hideTip(); cur = null; return; }
      if (!d) return;
      e.preventDefault();
      const c = cur || [grid.cols - 1 - d[0], 0 - d[1]];
      const col = Math.max(0, Math.min(grid.cols - 1, c[0] + d[0]));
      const row = Math.max(0, Math.min(grid.rows - 1, c[1] + d[1]));
      present(col, row);
    });
  }

  function mount(container, draw) {
    let lastW = 0;
    const run = () => {
      const w = Math.floor(container.clientWidth);
      if (!w || w === lastW) return;
      lastW = w;
      container.replaceChildren();
      draw(w);
    };
    new ResizeObserver(run).observe(container);
    run();
  }

  // ---------------------------------------------------------- lines
  /* opt: { x: [labels], xTicks: [{i, label}], tipTitle: i => string, rightPad, aria,
            panels: [{ title, height, fmt, yMax, series: [{ name, color, values, area, endLabel, marks: [{i, text}] }] }] } */
  function lines(container, opt) {
    mount(container, (W) => {
      const narrow = W < 520;
      const mL = 44, mR = narrow ? Math.min(opt.rightPad ?? 16, 44) : opt.rightPad ?? 16, n = opt.x.length;
      let cursor = 0;
      const lay = opt.panels.map((p) => {
        const top = cursor + (p.title ? 34 : 12), hgt = p.height ?? 240;
        cursor = top + hgt + 6;
        return { top, hgt };
      });
      const H = cursor + 20;
      const svg = s('svg', { width: W, height: H, role: 'img', tabindex: 0, 'aria-label': opt.aria || '' }, container);
      const X = (i) => mL + (n === 1 ? 0 : i * (W - mL - mR) / (n - 1));
      const gAxes = s('g', {}, svg), gData = s('g', {}, svg), gHover = s('g', {}, svg);
      const cross = s('line', { y1: lay[0].top, y2: lay[lay.length - 1].top + lay[lay.length - 1].hgt, 'stroke-width': 1, style: { stroke: 'var(--axis)', display: 'none' } }, gHover);
      const dots = [];

      opt.panels.forEach((p, pi) => {
        const { top, hgt } = lay[pi];
        const dataMax = Math.max(...p.series.flatMap((se) => se.values.filter((v) => v != null)));
        const ticks = niceTicks(p.yMax ?? dataMax, p.ticks ?? 4);
        const yTop = ticks[ticks.length - 1];
        const Y = (v) => top + hgt - (v / yTop) * hgt;
        if (p.title) s('text', { x: 0, y: top - 12, class: 'ptitle' }, gAxes, p.title);
        for (const t of ticks) {
          s('line', { x1: mL, x2: W - mR, y1: Y(t), y2: Y(t), 'stroke-width': 1, style: { stroke: t === 0 ? 'var(--axis)' : 'var(--grid)' } }, gAxes);
          s('text', { x: mL - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, gAxes, p.fmt(t));
        }
        p.series.forEach((se) => {
          let d = '', pen = false, first = null, last = null;
          se.values.forEach((v, i) => {
            if (v == null) { pen = false; return; }
            d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`;
            pen = true;
            if (first == null) first = i;
            last = i;
          });
          if (se.area && first != null) {
            s('path', { d: `${d}L${X(last).toFixed(1)},${Y(0)}L${X(first).toFixed(1)},${Y(0)}Z`, style: { fill: se.color, fillOpacity: 0.1 } }, gData);
          }
          s('path', { d, fill: 'none', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', style: { stroke: se.color } }, gData);
          const point = (i) => s('circle', { cx: X(i), cy: Y(se.values[i]), r: 4, 'stroke-width': 2, style: { fill: se.color, stroke: 'var(--surface)' } }, gData);
          const label = (i, value, name, where) => {
            const w = textW(value, 12, 650) + (name ? textW(' ' + name, 12) : 0);
            let x = X(i) + 9, y = Y(se.values[i]) + 4, anchor = 'start';
            if (where === 'above' || x + w > W - 2) {
              x = Math.max(mL + w / 2, Math.min(W - 2 - w / 2, X(i))); y = Y(se.values[i]) - 10; anchor = 'middle';
            }
            const t = s('text', { x, y, 'text-anchor': anchor, class: 'dl' }, gData);
            s('tspan', { class: 'v' }, t, value);
            if (name) s('tspan', {}, t, ' ' + name);
          };
          if (se.endLabel && last != null) { point(last); label(last, p.fmt(se.values[last]), se.endLabel === true || narrow ? '' : se.endLabel); }
          for (const m of se.marks || []) { point(m.i); label(m.i, p.fmt(se.values[m.i]), m.text, 'above'); }
          const dot = s('circle', { r: 4, 'stroke-width': 2, style: { fill: se.color, stroke: 'var(--surface)', display: 'none' } }, gHover);
          dots.push({ dot, se, Y, p });
        });
      });

      const axisY = lay[lay.length - 1].top + lay[lay.length - 1].hgt;
      let freeFrom = -Infinity;
      for (const t of opt.xTicks) {
        const anchor = t.i === 0 ? 'start' : t.i === n - 1 && !opt.rightPad ? 'end' : 'middle';
        const w = textW(t.label, 11), left = X(t.i) - (anchor === 'start' ? 0 : anchor === 'end' ? w : w / 2);
        if (left < freeFrom) continue;
        freeFrom = left + w + 8;
        s('text', { x: X(t.i), y: axisY + 16, 'text-anchor': anchor, class: 'tick' }, gAxes, t.label);
      }

      const clear = () => { cross.style.display = 'none'; dots.forEach((d) => (d.dot.style.display = 'none')); };
      readout(svg, { cols: n, rows: 1 },
        (px) => (px < mL - 6 || px > W - mR + 6 ? null : [Math.max(0, Math.min(n - 1, Math.round((px - mL) / ((W - mL - mR) / Math.max(1, n - 1))))), 0]),
        (i) => {
          cross.style.display = '';
          cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i));
          const rows = [];
          let anchorY = lay[0].top;
          dots.forEach(({ dot, se, Y, p }, k) => {
            const v = se.values[i];
            if (v == null) { dot.style.display = 'none'; return; }
            dot.style.display = '';
            dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(v));
            if (k === 0) anchorY = Y(v);
            rows.push({ color: se.color, value: p.fmt(v), name: se.tipName ? se.tipName(i) : se.name });
          });
          return rows.length ? { x: X(i), y: anchorY, title: opt.tipTitle(i), rows } : null;
        }, clear);
    });
  }

  // ---------------------------------------------------------- columns
  /* opt: { x: [labels], series: [{name, color, values}], fmt, yMax, height, labelAt: [i], tipRows: i => rows, tipNote: i => string, aria } */
  function columns(container, opt) {
    mount(container, (W) => {
      const mL = 44, mR = 8, top = 18, hgt = opt.height ?? 240, n = opt.x.length;
      const H = top + hgt + 26;
      const svg = s('svg', { width: W, height: H, role: 'img', tabindex: 0, 'aria-label': opt.aria || '' }, container);
      const band = (W - mL - mR) / n, bw = Math.max(3, Math.min(24, band - 2));
      const totals = opt.x.map((_, i) => opt.series.reduce((a, se) => a + (se.values[i] || 0), 0));
      const ticks = niceTicks(opt.yMax ?? Math.max(...totals), 4);
      const yTop = ticks[ticks.length - 1];
      const Y = (v) => top + hgt - (v / yTop) * hgt;
      for (const t of ticks) {
        s('line', { x1: mL, x2: W - mR, y1: Y(t), y2: Y(t), 'stroke-width': 1, style: { stroke: t === 0 ? 'var(--axis)' : 'var(--grid)' } }, svg);
        s('text', { x: mL - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'tick' }, svg, opt.fmt(t));
      }
      const wash = s('rect', { y: top - 6, width: band, height: hgt + 6, rx: 3, style: { fill: 'var(--wash)', display: 'none' } }, svg);
      const cx = (i) => mL + band * (i + 0.5);
      opt.x.forEach((label, i) => {
        let acc = 0;
        const live = opt.series.map((se, k) => ({ se, k, v: se.values[i] || 0 })).filter((o) => o.v > 0);
        live.forEach((o, j) => {
          const y1 = Y(acc) - (j > 0 ? 2 : 0), y0 = Y(acc + o.v);
          acc += o.v;
          if (y1 - y0 < 0.75) return;
          const x0 = cx(i) - bw / 2, isTop = j === live.length - 1;
          const r = isTop ? Math.min(4, bw / 2, y1 - y0) : 0;
          const d = `M${x0},${y1}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bw - r}Q${x0 + bw},${y0} ${x0 + bw},${y0 + r}V${y1}Z`;
          s('path', { d, style: { fill: o.se.color } }, svg);
        });
        if ((opt.labelAt || []).includes(i)) {
          s('text', { x: cx(i), y: Y(totals[i]) - 6, 'text-anchor': 'middle', class: 'dl' }, svg)
            .appendChild(s('tspan', { class: 'v' }, null, opt.fmt(totals[i])));
        }
        const short = band < 34;
        if (!short || band >= 22 || i % 2 === (n - 1) % 2) {
          s('text', { x: cx(i), y: top + hgt + 16, 'text-anchor': 'middle', class: 'tick' }, svg, short ? '’' + String(label).slice(-2) : label);
        }
      });
      readout(svg, { cols: n, rows: 1 },
        (px) => (px < mL || px > W - mR ? null : [Math.min(n - 1, Math.floor((px - mL) / band)), 0]),
        (i) => {
          wash.style.display = '';
          wash.setAttribute('x', mL + band * i);
          const rows = opt.tipRows ? opt.tipRows(i)
            : opt.series.map((se) => ({ color: se.color, value: opt.fmt(se.values[i] || 0), name: se.name })).reverse();
          return { x: cx(i), y: Y(totals[i]), title: String(opt.x[i]), rows, note: opt.tipNote ? opt.tipNote(i) : '' };
        },
        () => (wash.style.display = 'none'));
    });
  }

  // ---------------------------------------------------------- heatmap
  /* opt: { cols: [labels], rows: [{label, note, t: [0..1], tip: c => {value, name}}], color, aria } */
  function heatmap(container, opt) {
    mount(container, (W) => {
      const compact = W < 560;
      const labelW = Math.ceil(Math.max(...opt.rows.map((r) => textW(r.label, 12)))) + 12;
      const noteW = compact ? 0 : Math.ceil(Math.max(...opt.rows.map((r) => textW(r.note, 11)))) + 12;
      const nC = opt.cols.length, top = 22, rowH = 24, gap = 2;
      const width = Math.max(W, labelW + noteW + nC * 14);
      const cw = (width - labelW - noteW) / nC;
      container.style.overflowX = width > W ? 'auto' : '';
      const H = top + opt.rows.length * rowH + 4;
      const svg = s('svg', { width, height: H, role: 'img', tabindex: 0, 'aria-label': opt.aria || '' }, container);
      opt.cols.forEach((c, i) => {
        if (cw < 26 && i % 2 !== (nC - 1) % 2) return;
        s('text', { x: labelW + cw * (i + 0.5), y: 12, 'text-anchor': 'middle', class: 'tick' }, svg, cw < 34 ? '’' + String(c).slice(-2) : c);
      });
      opt.rows.forEach((r, ri) => {
        const y = top + ri * rowH;
        s('text', { x: 0, y: y + rowH / 2 + 3, class: 'rowlabel' }, svg, r.label);
        r.t.forEach((t, ci) => {
          s('rect', { x: labelW + cw * ci + gap / 2, y: y + gap / 2, width: cw - gap, height: rowH - gap, rx: 2, style: { fill: opt.color, fillOpacity: (0.05 + 0.95 * t).toFixed(3) } }, svg);
        });
        if (!compact) s('text', { x: width, y: y + rowH / 2 + 3, 'text-anchor': 'end', class: 'rownote' }, svg, r.note);
      });
      const ring = s('rect', { width: cw - gap, height: rowH - gap, rx: 2, fill: 'none', 'stroke-width': 1.5, style: { stroke: 'var(--ink)', display: 'none' } }, svg);
      readout(svg, { cols: nC, rows: opt.rows.length },
        (px, py) => {
          const c = Math.floor((px - labelW) / cw), r = Math.floor((py - top) / rowH);
          return c < 0 || c >= nC || r < 0 || r >= opt.rows.length ? null : [c, r];
        },
        (c, r) => {
          ring.style.display = '';
          ring.setAttribute('x', labelW + cw * c + gap / 2);
          ring.setAttribute('y', top + r * rowH + gap / 2);
          const tip = opt.rows[r].tip(c);
          return { x: labelW + cw * (c + 0.5), y: top + r * rowH, title: `${opt.rows[r].label}, ${opt.cols[c]}`, rows: [{ color: opt.color, value: tip.value, name: tip.name }] };
        },
        () => (ring.style.display = 'none'));
    });
  }

  // ---------------------------------------------------------- diverging bars
  /* opt: { rows: [{label, value, tip}], fmt, pos, neg, aria } */
  function diverging(container, opt) {
    mount(container, (W) => {
      const narrow = W < 520;
      const labelW = narrow ? 0 : Math.ceil(Math.max(...opt.rows.map((r) => textW(r.label, 12)))) + 12;
      const valW = Math.ceil(Math.max(...opt.rows.map((r) => textW(opt.fmt(r.value), 12, 650)))) + 8;
      const rowH = narrow ? 42 : 24, bar = 14, top = 4, barTop = narrow ? 20 : 5;
      const H = top + opt.rows.length * rowH + 4;
      const svg = s('svg', { width: W, height: H, role: 'img', tabindex: 0, 'aria-label': opt.aria || '' }, container);
      const lo = Math.min(0, ...opt.rows.map((r) => r.value)), hi = Math.max(0, ...opt.rows.map((r) => r.value));
      const x0 = labelW + valW, x1 = W - valW;
      const X = (v) => x0 + ((v - lo) / (hi - lo || 1)) * (x1 - x0);
      const wash = s('rect', { x: 0, width: W, height: rowH, rx: 3, style: { fill: 'var(--wash)', display: 'none' } }, svg);
      opt.rows.forEach((r, i) => {
        const y = top + i * rowH, by = y + barTop, a = X(0), b = X(r.value);
        s('text', { x: 0, y: narrow ? y + 13 : by + bar / 2 + 4, class: 'rowlabel' }, svg, r.label);
        const len = Math.abs(b - a), rad = Math.min(4, len);
        if (len >= 0.75) {
          const d = r.value >= 0
            ? `M${a},${by}H${b - rad}Q${b},${by} ${b},${by + rad}V${by + bar - rad}Q${b},${by + bar} ${b - rad},${by + bar}H${a}Z`
            : `M${a},${by}H${b + rad}Q${b},${by} ${b},${by + rad}V${by + bar - rad}Q${b},${by + bar} ${b + rad},${by + bar}H${a}Z`;
          s('path', { d, style: { fill: r.value >= 0 ? opt.pos : opt.neg } }, svg);
        }
        const t = s('text', { x: r.value >= 0 ? b + 6 : b - 6, y: by + bar / 2 + 4, 'text-anchor': r.value >= 0 ? 'start' : 'end', class: 'dl' }, svg);
        s('tspan', { class: 'v' }, t, opt.fmt(r.value));
      });
      s('line', { x1: X(0), x2: X(0), y1: top, y2: H - 4, 'stroke-width': 1, style: { stroke: 'var(--axis)' } }, svg);
      readout(svg, { cols: 1, rows: opt.rows.length },
        (px, py) => { const r = Math.floor((py - top) / rowH); return r < 0 || r >= opt.rows.length ? null : [0, r]; },
        (c, r) => {
          wash.style.display = '';
          wash.setAttribute('y', top + r * rowH);
          const row = opt.rows[r];
          return { x: X(row.value), y: top + r * rowH, title: row.label, rows: [{ color: row.value >= 0 ? opt.pos : opt.neg, value: opt.fmt(row.value), name: row.tip }] };
        },
        () => (wash.style.display = 'none'));
    });
  }

  // ---------------------------------------------------------- legend + table
  function legend(container, items) {
    container.replaceChildren();
    for (const it of items) {
      const item = h('span', { class: 'item' }, container);
      const sw = h('span', { class: it.kind || 'sw' }, item);
      sw.style.background = it.color;
      h('span', {}, item, it.name);
    }
  }
  function table(container, header, rows) {
    const d = h('details', { class: 'table' }, container);
    h('summary', {}, d, 'Data table');
    const t = h('table', {}, h('div', { class: 'scroll' }, d));
    const hr = h('tr', {}, h('thead', {}, t));
    header.forEach((x) => h('th', { scope: 'col' }, hr, x));
    const body = h('tbody', {}, t);
    rows.forEach((r) => { const tr = h('tr', {}, body); r.forEach((x) => h('td', {}, tr, x == null ? '' : String(x))); });
  }

  return { lines, columns, heatmap, diverging, legend, table, h };
})();
