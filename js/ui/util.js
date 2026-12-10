// Shared UI helpers (Agent A).
import { CHERY_Q } from '../car.js';
import { chargersAlong } from '../corridor.js';
import { fetchRoutes } from '../routing.js';
import { suggest, evaluate } from '../planner.js';
import { searchPlaces, parseCoords, debounce } from '../geocode.js';

export function h(tag, a, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, v);
  }
  const add = (c) => { if (Array.isArray(c)) c.forEach(add); else if (c != null && c !== false) n.append(c.nodeType ? c : String(c)); };
  kids.forEach(add);
  return n;
}

const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icons = {
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
  bookmark: svg('<path d="M6 4h12v17l-6-4-6 4z"/>'),
  map: svg('<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
  locate: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  ext: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>'),
};

export const pct = (x) => `${Math.round(x * 100)}%`;
export function dur(min) {
  min = Math.round(min);
  const hh = Math.floor(min / 60), m = min % 60;
  return hh ? `${hh}h ${String(m).padStart(2, '0')}m` : `${m} min`;
}
export function clock(min, base = new Date()) {
  const d = new Date(base.getTime() + min * 60000);
  const t = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  return d.getDate() === base.getDate() ? t : `${t} +1`;
}
export const short = (p) => (p && p.label ? String(p.label).split(',')[0] : '');

export function goBack(ctx, fallback) {
  if (history.length > 1) history.back(); else ctx.go(fallback);
}
export function topbar(ctx, { back, title, right } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'Back', onclick: () => goBack(ctx, back), html: icons.back }) : h('span', { class: 'brand' }, title || 'EV Trip'),
    h('div', { class: 'topbar-r' }, right));
}

export const carFor = (s) => ({ ...CHERY_Q, usableKwh: s.usableKwh, consumptionFactor: s.consumptionFactor });
export const selRoute = (state) => state.routes.find((r) => r.id === state.routeId) || state.routes[0];
const ll = (p) => [p.lon, p.lat];

export async function fetchAll(ctx, from = ctx.state.from) {
  const { state, store } = ctx;
  const key = store.getSettings().orsKey;
  if (!key) throw new Error('Add your routing key in Settings');
  const routes = await fetchRoutes({ from: ll(from), to: ll(state.to), via: state.via ? ll(state.via) : undefined, key });
  state.routes = routes;
  if (!routes.find((r) => r.id === state.routeId)) state.routeId = routes[0].id;
  return routes;
}

const candCache = new WeakMap();
export async function candidatesFor(ctx, route) {
  if (candCache.has(route)) return candCache.get(route);
  const data = await ctx.store.loadChargers();
  const all = Array.isArray(data) ? data : (data && data.chargers) || [];
  const c = chargersAlong(route, all, { dcOnly: true });
  candCache.set(route, c);
  return c;
}
export function optsFor(ctx, route, candidates) {
  const s = ctx.store.getSettings();
  return { route, candidates, car: carFor(s), startSoc: ctx.state.startSoc, minChargerSoc: s.minChargerSoc, minArrivalSoc: s.minArrivalSoc };
}

// Makes sure routes, candidates and picks exist. Returns null (after redirect) if the trip is incomplete.
export async function loadTrip(ctx) {
  const { state } = ctx;
  if (!state.routes.length && state.from && state.to && state.from.lat != null) await fetchAll(ctx);
  if (!state.routes.length) { ctx.go('#plan'); return null; }
  const route = selRoute(state);
  const cands = await candidatesFor(ctx, route);
  state.candidates = cands;
  const opts = optsFor(ctx, route, cands);
  const sug = suggest(opts);
  const suggested = new Set(sug.feasible ? sug.stops.map((s) => s.id) : []);
  if (!state.picks) state.picks = [...suggested];
  return { route, cands, opts, suggested };
}

export function getPosition() {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Location unavailable'));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude, label: 'Current location', gps: true }),
      () => rej(new Error('Location unavailable')), { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 });
  });
}

// Search field with a results list. onPick({lat, lon, label}).
export function placeSearch(ctx, { placeholder, value = '', onPick, autofocus, fallback = 'Destination' }) {
  const input = h('input', { class: 'field', type: 'search', placeholder, value, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': placeholder });
  const list = h('div', { class: 'results', role: 'listbox' });
  let seq = 0;
  const row = (title, sub, p) => h('button', { class: 'result', type: 'button', onclick: () => { list.replaceChildren(); onPick(p.coord ? { ...p, label: fallback } : p); } }, h('span', {}, title), sub ? h('small', {}, sub) : null);
  const msg = (t) => list.replaceChildren(h('div', { class: 'note' }, t));
  const run = debounce(async () => {
    const text = input.value.trim();
    const my = ++seq;
    if (text.length < 2) return list.replaceChildren();
    const c = parseCoords(text);
    if (c) return list.replaceChildren(row('Use this point', c.label, c));
    try {
      const r = await searchPlaces(text, ctx.store.getSettings().orsKey);
      if (my !== seq) return;
      if (!r.length) return msg('No places found');
      list.replaceChildren(...r.map((p) => row(p.label, p.sub, p)));
    } catch (e) { if (my === seq) msg(e.message); }
  }, 300);
  input.addEventListener('input', run);
  const wrap = h('div', { class: 'search' }, input, list);
  if (autofocus) setTimeout(() => input.focus(), 50);
  return wrap;
}

// Small modal asking for a battery percentage. Resolves to a fraction or null.
export function askBattery(def) {
  return new Promise((resolve) => {
    const inp = h('input', { class: 'field', type: 'number', inputmode: 'numeric', min: 5, max: 100, step: 5, value: Math.round(def * 100), 'aria-label': 'Battery percent' });
    const done = (v) => { ov.remove(); resolve(v); };
    const ov = h('div', { class: 'overlay', onclick: (e) => { if (e.target === ov) done(null); } },
      h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true' },
        h('h2', {}, 'Battery right now'), inp,
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn secondary', onclick: () => done(null) }, 'Cancel'),
          h('button', { class: 'btn primary', onclick: () => { const v = Number(inp.value); done(v >= 5 && v <= 100 ? v / 100 : null); } }, 'Re-plan'))));
    document.body.append(ov);
    inp.focus(); inp.select();
  });
}

export { evaluate, suggest };
