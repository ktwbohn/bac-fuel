const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem('bacfuel.' + k) || d; } catch { return d; } },
                set: (k, v) => { try { localStorage.setItem('bacfuel.' + k, v); } catch { /* private mode */ } } };
const state = { fuel: store.get('fuel', 'regular'), sort: store.get('sort', 'price'), here: null, stations: [], asOf: null, status: 'loading' };
let config;

// A Cardog station id is the geohash of where the station stands.
function geohash(id) {
  const alphabet = '0123456789bcdefghjkmnpqrstuvwxyz';
  const lat = [-90, 90], lng = [-180, 180];
  let even = true;
  for (const ch of id) {
    const n = alphabet.indexOf(ch);
    if (n < 0) return null;
    for (let bit = 4; bit >= 0; bit--) {
      const r = even ? lng : lat, mid = (r[0] + r[1]) / 2;
      r[(n >> bit) & 1 ? 0 : 1] = mid;
      even = !even;
    }
  }
  return { lat: (lat[0] + lat[1]) / 2, lng: (lng[0] + lng[1]) / 2 };
}

function km(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lng - a.lng) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// The API docs name the price fields but not how they nest, so find prices wherever they sit.
function readPrices(node, path = [], out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Number.isFinite(node.centsPerLitre)) {
    const words = [node.fuel, ...path].filter(x => typeof x === 'string');
    const named = ['regular', 'midgrade', 'premium', 'diesel', 'e85', 'propane'].find(f => words.includes(f));
    out.push({ fuel: named || (node.fuelType === 'fuel-type:diesel' ? 'diesel' : null), cents: node.centsPerLitre,
      payment: node.payment || (path.includes('cash') ? 'cash' : 'credit'), postedAt: node.postedAt });
    return out;
  }
  for (const [k, v] of Object.entries(node)) readPrices(v, [...path, k], out);
  return out;
}

function readStations(raw) {
  const list = Array.isArray(raw) ? raw : Object.values(raw).find(Array.isArray) || raw.data?.stations || [];
  return list.map(s => {
    const a = s.address;
    return { name: s.name || s.brand || 'Fuel station', pos: geohash(String(s.id || '')),
      address: typeof a === 'string' ? a : a ? [a.street || a.line1, a.city || a.locality].filter(Boolean).join(', ') : '',
      prices: readPrices(s.prices) };
  });
}

function ago(when) {
  const h = (Date.now() - new Date(when)) / 36e5;
  if (!Number.isFinite(h)) return '';
  return h < 1 ? 'just now' : h < 24 ? `${Math.floor(h)} h ago` : `${Math.floor(h / 24)} d ago`;
}

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function render() {
  for (const key of ['fuel', 'sort'])
    for (const b of $(key).children) b.setAttribute('aria-pressed', b.dataset.v === state[key]);

  const from = state.here || config.center;
  const rows = state.stations.map(s => {
    const own = s.prices.filter(p => p.fuel === state.fuel);
    // The card price is what most people pay; a cash-only price is labelled.
    const p = own.find(x => x.payment !== 'cash') || own[0];
    return p && { ...s, ...p, dist: s.pos ? km(from, s.pos) : Infinity };
  }).filter(Boolean);
  rows.sort(state.sort === 'near' ? (a, b) => a.dist - b.dist || a.cents - b.cents : (a, b) => a.cents - b.cents || a.dist - b.dist);
  const best = Math.min(...rows.map(r => r.cents));

  $('list').replaceChildren(...rows.map(r => {
    const li = el('li'), a = el('a'), who = el('div', null, 'who'), price = el('div', null, 'price' + (r.cents === best ? ' best' : ''));
    a.href = 'https://www.google.com/maps/dir/?api=1&destination=' +
      encodeURIComponent(r.pos ? `${r.pos.lat.toFixed(5)},${r.pos.lng.toFixed(5)}` : `${r.name} ${r.address}`);
    a.target = '_blank'; a.rel = 'noopener';
    const dist = Number.isFinite(r.dist) ? `${r.dist.toFixed(r.dist < 10 ? 1 : 0)} km from ${state.here ? 'you' : config.center.name}` : '';
    who.append(el('b', r.name), el('span', r.address), el('span', dist));
    price.append(el('b', r.cents.toFixed(1)), el('span', [r.payment === 'cash' && 'cash', r.postedAt && ago(r.postedAt)].filter(Boolean).join(' · ')));
    a.append(who, price); li.append(a);
    return li;
  }));

  const day = state.asOf && new Date(state.asOf.length === 10 ? state.asOf + 'T12:00:00' : state.asOf);
  $('updated').textContent = day ? 'As of ' + day.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }) : '';
  const name = state.fuel === 'diesel' ? 'diesel' : 'gas';
  const note = state.status === 'loading' ? 'Loading prices…'
    : state.status === 'missing' ? 'Daily prices are not connected yet. Use the GasBuddy buttons below for now.'
    : state.status === 'error' ? 'Could not load prices. Use the GasBuddy buttons below, or try again when you have signal.'
    : !rows.length ? `No ${name} prices posted in the last week within ${config.radiusKm} km of ${config.center.name}.`
    : day && Date.now() - day > 3 * 864e5 ? 'These prices are more than 3 days old. The daily update may have stopped.' : '';
  $('note').textContent = note;
  $('note').hidden = !note;
}

async function load() {
  try {
    const res = await fetch('prices.json');
    if (res.status === 404) state.status = 'missing';
    else if (!res.ok) throw new Error(res.status);
    else {
      const raw = await res.json();
      state.stations = readStations(raw);
      state.asOf = raw.asOf || raw.meta?.asOf || null;
      state.status = 'ok';
    }
  } catch (err) {
    console.error(err);
    if (state.status !== 'ok') state.status = 'error';
  }
  render();
}

function locate() {
  navigator.geolocation?.getCurrentPosition(p => {
    state.here = { lat: p.coords.latitude, lng: p.coords.longitude };
    render();
  }, () => {}, { maximumAge: 300000, timeout: 10000 });
}

config = await (await fetch('config.json')).json();
$('ver').textContent = 'v' + self.APP_VERSION;
$('towns').append(...config.towns.map(t => {
  const a = el('a', t);
  a.href = 'https://www.gasbuddy.com/gasprices/saskatchewan/' + t.toLowerCase().replaceAll(' ', '-');
  a.target = '_blank'; a.rel = 'noopener';
  return a;
}));
for (const key of ['fuel', 'sort']) $(key).addEventListener('click', e => {
  const v = e.target.dataset.v;
  if (!v) return;
  state[key] = v;
  store.set(key, v);
  if (v === 'near') locate();
  render();
});
render();
load();
if (state.sort === 'near') locate();
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
navigator.serviceWorker?.register('sw.js');
