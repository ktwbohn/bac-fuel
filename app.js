const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem('bacfuel.' + k) || d; } catch { return d; } },
                set: (k, v) => { try { localStorage.setItem('bacfuel.' + k, v); } catch { /* private mode */ } } };
const state = { fuel: store.get('fuel', 'regular'), data: null, status: 'loading' };
const NS = 'http://www.w3.org/2000/svg';
const day = d => new Date(d + 'T12:00:00');
const short = d => day(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function svg(tag, attrs) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

// Price about a week before the latest one (the last weekday on or before 7 days earlier).
function weekAgo(points) {
  const last = day(points.at(-1)[0]);
  for (let i = points.length - 2; i >= 0; i--) if (last - day(points[i][0]) >= 7 * 864e5) return points[i];
  return null;
}

// 60-day trend line; touching or hovering shows that day's price under the tile.
function sparkline(points, caption, idle) {
  const W = 300, H = 48, pad = 5;
  const ys = points.map(p => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  const x = i => pad + (W - 2 * pad) * (points.length > 1 ? i / (points.length - 1) : 1);
  const y = v => H - pad - (H - 2 * pad) * (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  s.append(svg('polyline', { points: points.map((p, i) => `${x(i)},${y(p[1])}`).join(' '), class: 'line' }));
  const end = svg('circle', { cx: x(points.length - 1), cy: y(ys.at(-1)), r: 4, class: 'end' });
  const dot = svg('circle', { r: 4, class: 'hover', visibility: 'hidden' });
  s.append(end, dot);
  const show = e => {
    const box = s.getBoundingClientRect();
    const i = Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (points.length - 1));
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(points[i][1])); dot.setAttribute('visibility', 'visible');
    caption.textContent = `${short(points[i][0])}: ${points[i][1].toFixed(1)}`;
  };
  const hide = () => { dot.setAttribute('visibility', 'hidden'); caption.textContent = idle; };
  s.addEventListener('pointermove', show);
  s.addEventListener('pointerdown', show);
  s.addEventListener('pointerleave', hide);
  s.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') hide(); });
  return s;
}

function render() {
  for (const b of $('fuel').children) b.setAttribute('aria-pressed', b.dataset.v === state.fuel);
  const cities = Object.entries(state.data?.fuels?.[state.fuel] || {}).filter(([, p]) => p.length)
    .sort(([a], [b]) => a.localeCompare(b));
  const low = Math.min(...cities.map(([, p]) => p.at(-1)[1]));

  $('cities').replaceChildren(...cities.map(([city, points]) => {
    const [date, price] = points.at(-1);
    const before = weekAgo(points);
    const tile = el('section', null, 'tile');
    const head = el('div', null, 'head');
    head.append(el('h3', city));
    if (price === low && cities.length > 1) head.append(el('span', 'Lowest', 'tag'));
    const value = el('div', null, 'value');
    value.append(el('b', price.toFixed(1)), el('span', '¢/L'));
    if (before) {
      const d = price - before[1];
      const word = Math.abs(d) < 0.05 ? 'no change' : `${d > 0 ? '▲ up' : '▼ down'} ${Math.abs(d).toFixed(1)}`;
      value.append(el('span', `${word} since ${short(before[0])}`, 'delta ' + (d >= 0.05 ? 'up' : d <= -0.05 ? 'down' : '')));
    }
    const idle = `Trend from ${short(points[0][0])} to ${short(date)}`;
    const caption = el('div', idle, 'caption');
    tile.append(head, value, sparkline(points, caption, idle), caption);
    return tile;
  }));

  // Table view: the last 10 days for every city.
  const dates = [...new Set(cities.flatMap(([, p]) => p.map(q => q[0])))].sort().slice(-10).reverse();
  const head = el('tr');
  head.append(el('th', 'Day'), ...cities.map(([c]) => el('th', c)));
  $('table').querySelector('table').replaceChildren(head, ...dates.map(d => {
    const tr = el('tr');
    tr.append(el('td', short(d)), ...cities.map(([, p]) => el('td', p.find(q => q[0] === d)?.[1].toFixed(1) ?? '–')));
    return tr;
  }));
  $('table').hidden = !dates.length;

  const latest = cities.length ? cities.map(([, p]) => p.at(-1)[0]).sort().at(-1) : null;
  $('updated').textContent = latest ? 'As of ' + short(latest) : '';
  const note = state.status === 'loading' ? 'Loading prices…'
    : state.status === 'error' ? 'Could not load prices. Try again when you have signal, or use the GasBuddy buttons below.'
    : !cities.length ? 'No prices yet.'
    : Date.now() - day(latest) > 5 * 864e5 ? 'These prices are more than 5 days old. The daily update may have stopped.' : '';
  $('note').textContent = note;
  $('note').hidden = !note;
}

async function load() {
  try {
    const res = await fetch('prices.json');
    if (!res.ok) throw new Error('prices.json: ' + res.status);
    state.data = await res.json();
    state.status = 'ok';
  } catch (err) {
    console.error(err);
    if (state.status !== 'ok') state.status = 'error';
  }
  render();
}

const config = await (await fetch('config.json')).json();
$('ver').textContent = 'v' + self.APP_VERSION;
$('towns').append(...config.towns.map(t => {
  const a = el('a', t);
  a.href = 'https://www.gasbuddy.com/gasprices/saskatchewan/' + t.toLowerCase().replaceAll(' ', '-');
  a.target = '_blank'; a.rel = 'noopener';
  return a;
}));
$('fuel').addEventListener('click', e => {
  const v = e.target.dataset.v;
  if (!v) return;
  state.fuel = v;
  store.set('fuel', v);
  render();
});
render();
load();
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
navigator.serviceWorker?.register('sw.js');
