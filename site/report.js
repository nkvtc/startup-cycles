/* Wires site/data.js (window.REPORT, written by pipeline/build.py) into the page:
   headline tiles, the numbers quoted in the text, and every chart. */
(() => {
  const R = window.REPORT, { h } = Charts, yc = R.yc;
  const C = { s1: 'var(--s1)', s2: 'var(--s2)', s3: 'var(--s3)', s4: 'var(--s4)', s5: 'var(--s5)', neutral: 'var(--neutral)', neg: 'var(--neg)' };

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = (ym) => `${MONTHS[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
  const monthAdd = (ym, n) => { const k = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return `${Math.floor(k / 12)}-${String(k % 12 + 1).padStart(2, '0')}`; };
  const int = (v) => Math.round(v).toLocaleString('en-US');
  const pct = (v) => `${Math.round(v)}%`;
  const pct1 = (v) => `${v.toFixed(1)}%`;
  const mult = (v) => `${(v / 100).toFixed(1)}×`;
  const fill = (key, text) => document.querySelectorAll(`[data-fill="${key}"]`).forEach((e) => (e.textContent = text));

  function figure(id, { title, sub, source }) {
    const card = document.getElementById(id);
    card.className = 'card';
    h('h3', {}, card, title);
    if (sub) h('p', { class: 'sub' }, card, sub);
    const legend = h('div', { class: 'legend' }, card);
    const plot = h('div', { class: 'plot' }, card);
    const tableSlot = h('div', {}, card);
    h('p', { class: 'src' }, card, `Source: ${source}`);
    return { legend, plot, tableSlot };
  }
  const SRC_YC = 'Y Combinator company directory (yc-oss mirror)';

  // ------------------------------------------------------------ derived numbers
  const years = yc.themes.years, iY = years.length - 1, Y = years[iY];
  const theme = (id) => yc.themes.rows.find((r) => r.id === id);
  const ai = theme('ai'), hw = theme('hardware'), saas = theme('saas');
  const ipo = R.ipo, iIpo = ipo.months.length - 1;
  const iIpoPeak = ipo.t12.indexOf(Math.max(...ipo.t12));
  const iRetPeak = ipo.ret12.indexOf(Math.max(...ipo.ret12));
  const run = (id) => R.market.runs.find((r) => r.id === id);
  const aiRun = run('ai'), dc = run('dotcom'), zirp = run('zirp');
  const aiAge = aiRun.values.length - 1;
  const dcPeak = Math.max(...dc.values), dcLow = Math.min(...dc.values.slice(dc.values.indexOf(dcPeak)));

  const fetched = R.sources.yc.fetched_at ? new Date(R.sources.yc.fetched_at) : null;
  const fetchedText = fetched ? `${fetched.getUTCDate()} ${MONTHS[fetched.getUTCMonth()]} ${fetched.getUTCFullYear()}` : 'date not recorded';
  fill('edition', fetched ? `${MONTHS[fetched.getUTCMonth()]} ${fetched.getUTCFullYear()}` : '');
  fill('asof', `Data fetched ${fetchedText}. YC classes through ${Y}, IPOs through ${monthName(ipo.months[iIpo])}, markets through ${monthName(R.market.lastMonth)}.`);
  fill('year', Y); fill('year-3', Y - 3); fill('year-4', Y - 4);
  fill('ai-now', pct(ai.share[iY])); fill('ai-then', pct(ai.share[iY - 4]));
  fill('hw-now', pct(hw.share[iY])); fill('hw-then', pct(hw.share[iY - 3]));
  fill('saas-now', pct(saas.share[iY])); fill('saas-then', pct(saas.share[iY - 3]));
  fill('ipo-now', int(ipo.t12[iIpo])); fill('ipo-month', monthName(ipo.months[iIpo]));
  fill('ipo-peak', int(ipo.t12[iIpoPeak])); fill('ipo-peak-month', monthName(ipo.months[iIpoPeak]));
  fill('ret-peak', pct(ipo.ret12[iRetPeak])); fill('ret-peak-month', monthName(ipo.months[iRetPeak]));
  fill('ai-months', aiAge); fill('ai-mult', mult(aiRun.values[aiAge]));
  fill('dc-mult', mult(dc.values[aiAge])); fill('dc-peak', mult(dcPeak)); fill('dc-fall', pct(100 * (1 - dcLow / dcPeak)));
  fill('yc-total', int(yc.totalCompanies));
  fill('partial-year', yc.partialCohort.year); fill('partial-n', int(yc.partialCohort.n));

  // mature classes: 10 to 14 years old
  const out = Object.fromEntries(yc.outcomes.series.map((se) => [se.name, se]));
  const matureIdx = yc.outcomes.years.map((y, i) => (y >= Y - 14 && y <= Y - 10 ? i : -1)).filter((i) => i >= 0);
  const sum = (name) => matureIdx.reduce((a, i) => a + out[name].count[i], 0);
  const matureAll = sum('Acquired') + sum('Public') + sum('Active') + sum('Inactive');
  fill('mature-range', `${yc.outcomes.years[matureIdx[0]]}–${yc.outcomes.years[matureIdx[matureIdx.length - 1]]}`);
  fill('mature-exit', pct(100 * (sum('Acquired') + sum('Public')) / matureAll));
  fill('mature-dead', pct(100 * sum('Inactive') / matureAll));

  // ------------------------------------------------------------ tiles
  const tiles = document.getElementById('tiles');
  [
    { label: `YC's ${Y} class that mentions AI`, value: pct(ai.share[iY]), note: `${pct(ai.share[iY - 4])} in ${Y - 4}` },
    { label: `Hardware and robotics share of the ${Y} class`, value: pct(hw.share[iY]), note: `${pct(hw.share[iY - 3])} in ${Y - 3}` },
    { label: `US IPOs, 12 months to ${monthName(ipo.months[iIpo])}`, value: int(ipo.t12[iIpo]), note: `Record ${int(ipo.t12[iIpoPeak])}, 12 months to ${monthName(ipo.months[iIpoPeak])}` },
    { label: `Nasdaq, ${aiAge} months after ChatGPT`, value: mult(aiRun.values[aiAge]), note: `Dot-com run at the same age: ${mult(dc.values[aiAge])}` },
  ].forEach((t) => {
    const tile = h('div', { class: 'tile' }, tiles);
    h('div', { class: 'label' }, tile, t.label);
    h('div', { class: 'value' }, tile, t.value);
    h('div', { class: 'note' }, tile, t.note);
  });

  // ------------------------------------------------------------ 1. class size
  {
    const n = yc.cohorts.map((c) => c.n), iMax = n.indexOf(Math.max(...n));
    const base = yc.cohorts.find((c) => c.year === years[0]);
    const f = figure('fig-cohorts', {
      title: `YC's ${Y} class is ${Math.round(n[n.length - 1] / base.n)} times the size of its ${base.year} class`,
      sub: 'Companies listed in YC’s public directory, by batch year',
      source: `${SRC_YC}. YC moved from two batches a year to four during 2024–25.`,
    });
    Charts.columns(f.plot, {
      x: yc.cohorts.map((c) => c.year), series: [{ name: 'companies', color: C.s1, values: n }],
      fmt: int, height: 220, labelAt: [...new Set([iMax, n.length - 1])],
      tipNote: (i) => `${yc.cohorts[i].batches} ${yc.cohorts[i].batches === 1 ? 'batch' : 'batches'}`,
      aria: 'Column chart of YC companies per batch year',
    });
    Charts.table(f.tableSlot, ['Year', 'Companies', 'Batches'], yc.cohorts.map((c) => [c.year, int(c.n), c.batches]));
  }

  // ------------------------------------------------------------ 2. AI share
  {
    const agents = theme('agents');
    const f = figure('fig-ai', {
      title: `${pct(ai.share[iY])} of the ${Y} class mention AI`,
      sub: 'Share of each YC class whose tags or description match the theme',
      source: `${SRC_YC}. "AI agents" is a subset of AI, matched on the description only.`,
    });
    Charts.lines(f.plot, {
      x: years, xTicks: years.map((y, i) => ({ i, label: String(y) })).filter((t) => (iY - t.i) % 2 === 0),
      tipTitle: (i) => `${years[i]} class`, rightPad: 92, aria: 'Line chart of AI share of YC classes by year',
      panels: [{ height: 240, fmt: pct, yMax: 100, series: [
        { name: 'AI & machine learning', color: C.s1, values: ai.share, area: true, endLabel: 'AI' },
        { name: 'AI agents', color: C.s2, values: agents.share, endLabel: 'AI agents' },
      ] }],
    });
    Charts.legend(f.legend, [{ name: 'AI & machine learning', color: C.s1, kind: 'ln' }, { name: 'AI agents', color: C.s2, kind: 'ln' }]);
    Charts.table(f.tableSlot, ['Year', 'AI & machine learning', 'AI agents'], years.map((y, i) => [y, pct1(ai.share[i]), pct1(agents.share[i])]));
  }

  // ------------------------------------------------------------ 3. momentum
  {
    const rows = yc.themes.rows.map((r) => ({
      label: r.label, value: +(r.share[iY] - r.share[iY - 3]).toFixed(1),
      tip: `points: ${pct1(r.share[iY - 3])} in ${Y - 3}, ${pct1(r.share[iY])} in ${Y}`,
      a: r.share[iY - 3], b: r.share[iY],
    })).sort((p, q) => q.value - p.value);
    const pts = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
    const f = figure('fig-momentum', {
      title: `What gained and lost ground between ${Y - 3} and ${Y}`,
      sub: 'Change in share of the YC class, percentage points',
      source: SRC_YC,
    });
    Charts.diverging(f.plot, { rows, fmt: pts, pos: C.s1, neg: C.neg, aria: 'Bar chart of change in theme share over three years' });
    Charts.legend(f.legend, [{ name: 'Gained share', color: C.s1 }, { name: 'Lost share', color: C.neg }]);
    Charts.table(f.tableSlot, ['Theme', String(Y - 3), String(Y), 'Change (points)'], rows.map((r) => [r.label, pct1(r.a), pct1(r.b), pts(r.value)]));
  }

  // ------------------------------------------------------------ 4. waves heatmap
  {
    const rows = [...yc.themes.rows].sort((p, q) => p.peakYear - q.peakYear || q.peakShare - p.peakShare);
    const f = figure('fig-waves', {
      title: 'Themes peak one after another',
      sub: 'Share of each YC class in a theme, scaled to that theme’s own peak. Rows are ordered by peak year.',
      source: `${SRC_YC}. A company can count toward several themes.`,
    });
    Charts.heatmap(f.plot, {
      cols: years, color: C.s1, aria: 'Heatmap of theme share by YC class year',
      rows: rows.map((r) => ({
        label: r.label, note: `peak ${pct(r.peakShare)}, ${r.peakYear}`,
        t: r.share.map((v) => (r.peakShare ? v / r.peakShare : 0)),
        tip: (c) => ({ value: pct1(r.share[c]), name: `of the class (${int(r.count[c])} companies)` }),
      })),
    });
    Charts.legend(f.legend, [{ name: 'None of the class → the theme’s peak share', kind: 'ramp', color: 'linear-gradient(90deg, color-mix(in srgb, var(--s1) 5%, transparent), var(--s1))' }]);
    Charts.table(f.tableSlot, ['Theme', ...years.map(String)], rows.map((r) => [r.label, ...r.share.map(pct1)]));
  }

  // ------------------------------------------------------------ 5. industry mix
  {
    const palette = [C.s1, C.s2, C.s3, C.s4, C.s5, C.neutral];
    const series = yc.industries.series.map((se, k) => ({ name: se.name, color: palette[k], values: se.share, count: se.count }));
    const consumer = series.find((x) => x.name === 'Consumer');
    const f = figure('fig-industry', {
      title: `Consumer startups fell from ${pct(consumer.values[0])} of the class to ${pct(consumer.values[iY])}`,
      sub: 'Share of each YC class by YC’s top-level industry label',
      source: `${SRC_YC}. "Other" is education, real estate and construction, government and unlabelled.`,
    });
    Charts.columns(f.plot, {
      x: yc.industries.years, series, fmt: pct, yMax: 100, height: 260, aria: 'Stacked column chart of industry mix by YC class year',
      tipRows: (i) => series.map((se) => ({ color: se.color, value: pct1(se.values[i]), name: `${se.name} (${int(se.count[i])})` })).reverse(),
    });
    Charts.legend(f.legend, series.map((se) => ({ name: se.name, color: se.color })));
    Charts.table(f.tableSlot, ['Year', ...series.map((se) => se.name)], yc.industries.years.map((y, i) => [y, ...series.map((se) => pct1(se.values[i]))]));
  }

  // ------------------------------------------------------------ 6. outcomes
  {
    const oy = yc.outcomes.years;
    const exited = oy.map((_, i) => +(out.Acquired.share[i] + out.Public.share[i]).toFixed(2));
    const series = [
      { name: 'Acquired or public', color: C.s1, values: exited },
      { name: 'Still active', color: C.s2, values: out.Active.share },
      { name: 'Inactive', color: C.neutral, values: out.Inactive.share },
    ];
    const f = figure('fig-outcomes', {
      title: 'Older classes show how long exits take',
      sub: 'Status today of the companies in each YC class',
      source: `${SRC_YC}. Status as listed on the day the data was fetched.`,
    });
    Charts.columns(f.plot, {
      x: oy, series, fmt: pct, yMax: 100, height: 260, aria: 'Stacked column chart of company status by YC class year',
      tipRows: (i) => [
        { color: C.neutral, value: pct1(out.Inactive.share[i]), name: `Inactive (${int(out.Inactive.count[i])})` },
        { color: C.s2, value: pct1(out.Active.share[i]), name: `Still active (${int(out.Active.count[i])})` },
        { color: C.s1, value: pct1(out.Acquired.share[i]), name: `Acquired (${int(out.Acquired.count[i])})` },
        { color: C.s1, value: pct1(out.Public.share[i]), name: `Public (${int(out.Public.count[i])})` },
      ],
    });
    Charts.legend(f.legend, series.map((se) => ({ name: se.name, color: se.color })));
    Charts.table(f.tableSlot, ['Year', 'Acquired', 'Public', 'Still active', 'Inactive'],
      oy.map((y, i) => [y, pct1(out.Acquired.share[i]), pct1(out.Public.share[i]), pct1(out.Active.share[i]), pct1(out.Inactive.share[i])]));
  }

  // ------------------------------------------------------------ 7. exit window
  {
    const start = ipo.months[0], last = [ipo.months[iIpo], R.rates.months[R.rates.months.length - 1]].sort()[1];
    const x = [];
    for (let m = start; m <= last; m = monthAdd(m, 1)) x.push(m);
    const align = (months, values) => { const map = new Map(months.map((m, i) => [m, values[i]])); return x.map((m) => (map.has(m) ? map.get(m) : null)); };
    const t12 = align(ipo.months, ipo.t12), ret = align(ipo.months, ipo.ret12), ff = align(R.rates.months, R.rates.value);
    const f = figure('fig-exit', {
      title: `${int(ipo.t12[iIpo])} IPOs in the last 12 months, against ${int(ipo.t12[iIpoPeak])} at the ${ipo.months[iIpoPeak].slice(0, 4)} peak`,
      sub: 'Three monthly series on one time axis',
      source: 'Jay R. Ritter, University of Florida (IPO counts and first-day returns); FRED, Federal Reserve Bank of St. Louis (federal funds rate).',
    });
    const fmtRate = (v) => `${(+v).toFixed(v % 1 ? 1 : 0)}%`;
    Charts.lines(f.plot, {
      x, xTicks: x.map((m, i) => ({ i, label: m.slice(0, 4) })).filter((t) => x[t.i].endsWith('-01') && +t.label % 10 === 0),
      tipTitle: (i) => monthName(x[i]), rightPad: 52, aria: 'Line charts of US IPO count, first-day returns and the federal funds rate since 1976',
      panels: [
        { title: 'US IPOs, trailing 12 months', height: 150, fmt: int, series: [{ name: 'IPOs, trailing 12 months', color: C.s1, values: t12, area: true, endLabel: true, marks: [{ i: x.indexOf(ipo.months[iIpoPeak]), text: monthName(ipo.months[iIpoPeak]) }] }] },
        { title: 'Average first-day return of those IPOs', height: 130, fmt: pct, series: [{ name: 'average first-day return', color: C.s1, values: ret, endLabel: true, marks: [{ i: x.indexOf(ipo.months[iRetPeak]), text: monthName(ipo.months[iRetPeak]) }] }] },
        { title: 'Federal funds rate', height: 130, fmt: fmtRate, series: [{ name: 'federal funds rate', color: C.s1, values: ff, endLabel: true }] },
      ],
    });
    Charts.table(f.tableSlot, ['Month', 'IPOs, trailing 12 months', 'Avg first-day return', 'Fed funds rate'],
      x.map((m, i) => [monthName(m), t12[i] == null ? '' : int(t12[i]), ret[i] == null ? '' : pct1(ret[i]), ff[i] == null ? '' : `${ff[i].toFixed(2)}%`]).reverse());
  }

  // ------------------------------------------------------------ 8. market runs
  {
    const runs = [dc, zirp, aiRun], colors = [C.s1, C.s2, C.s3];
    const len = Math.max(...runs.map((r) => r.values.length));
    const x = Array.from({ length: len }, (_, i) => i);
    const pad = (r) => x.map((i) => (i < r.values.length ? r.values[i] : null));
    const f = figure('fig-runs', {
      title: `${aiAge} months in, the AI run is at ${mult(aiRun.values[aiAge])}; the dot-com run was at ${mult(dc.values[aiAge])}`,
      sub: 'Nasdaq Composite, monthly average, indexed to 100 in the month each run began',
      source: 'Nasdaq Composite via FRED, Federal Reserve Bank of St. Louis.',
    });
    Charts.lines(f.plot, {
      x, xTicks: x.filter((i) => i % 12 === 0).map((i) => ({ i, label: i === 0 ? 'Start' : `${i / 12} yr` })),
      tipTitle: (i) => `Month ${i}`, rightPad: 118, aria: 'Line chart comparing three Nasdaq runs indexed to their starting month',
      panels: [{ height: 300, fmt: int, series: runs.map((r, k) => ({
        name: r.label, color: colors[k], values: pad(r), endLabel: r.label,
        tipName: (i) => `${r.label} (${monthName(monthAdd(r.start, i))})`,
      })) }],
    });
    Charts.legend(f.legend, runs.map((r, k) => ({ name: `${r.label}: from ${monthName(r.start)}, ${r.anchor}`, color: colors[k], kind: 'ln' })));
    Charts.table(f.tableSlot, ['Months since start', ...runs.map((r) => r.label)], x.map((i) => [i, ...runs.map((r) => (i < r.values.length ? r.values[i].toFixed(1) : ''))]));
  }

  // ------------------------------------------------------------ sources
  const list = document.getElementById('sources');
  for (const key of Object.keys(R.sources)) {
    const src = R.sources[key], li = h('li', {}, list);
    li.append(`${src.credit}. `);
    h('a', { href: src.url }, li, new URL(src.url).hostname);
  }
})();
