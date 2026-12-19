import * as store from './store.js';
import { h } from './ui/util.js';

const view = document.getElementById('view');
const statusEl = document.getElementById('status');
// Small live region: announce the screen name only, not the whole re-rendered view.
const announce = (t) => { if (statusEl) statusEl.textContent = t; };
const state = { from: null, to: null, via: null, startSoc: 0.9, routes: [], routeId: null, candidates: [], picks: null, plan: null };
const screens = {
  plan: './ui/plan.js', routes: './ui/routes.js', stops: './ui/stops.js', trip: './ui/trip.js',
  charger: './ui/charger.js', settings: './ui/settings.js', saved: './ui/saved.js',
};

export function applyTheme() {
  const t = store.getSettings().theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const ctx = { go, store, state };
let token = 0;

async function render() {
  const my = ++token;
  applyTheme();
  const name = (location.hash.slice(1) || 'plan').split('/')[0];
  view.replaceChildren();
  window.scrollTo(0, 0);
  const path = screens[name] || screens.plan;
  let mod;
  try { mod = await import(path); } catch (e) {
    if (my !== token) return;
    view.replaceChildren(h('div', { class: 'screen pad' }, h('h1', {}, 'Coming soon'), h('p', { class: 'sub' }, 'This screen is not ready yet.'),
      h('button', { class: 'btn secondary', onclick: () => go('#plan') }, 'Back to planner')));
    return;
  }
  if (my !== token) return;
  try { await mod.render(view, ctx); announce(name === 'plan' || !screens[name] ? 'Planner' : name[0].toUpperCase() + name.slice(1)); } catch (e) {
    if (my !== token) return;
    console.error(e && e.message);
    view.replaceChildren(h('div', { class: 'screen pad' }, h('h1', {}, 'Something went wrong'), h('p', { class: 'sub' }, String((e && e.message) || e)),
      h('button', { class: 'btn secondary', onclick: () => go('#plan') }, 'Back to planner')));
  }
}
window.addEventListener('hashchange', render);
render();
