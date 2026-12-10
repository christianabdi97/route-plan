import { h, icons, dur, topbar, placeSearch, fetchAll, candidatesFor, optsFor, short } from './util.js';
import { suggest } from '../planner.js';
import { createMap, showRoutes, onRouteTap, resizeMap } from './map.js';

export async function render(el, ctx) {
  const { state, go } = ctx;
  if (!state.routes.length) {
    if (state.from && state.to && state.from.lat != null) { el.append(h('div', { class: 'screen pad' }, h('p', { class: 'note' }, 'Finding routes...'))); try { await fetchAll(ctx); } catch { /* handled below */ } el.replaceChildren(); }
    if (!state.routes.length) return go('#plan');
  }
  const info = {};
  for (const r of state.routes) {
    const cands = await candidatesFor(ctx, r);
    const plan = suggest(optsFor(ctx, r, cands));
    info[r.id] = { cands, plan, fast: cands.filter((c) => (c.maxDcKw || 0) >= 50).length };
  }
  const root = h('div', { class: 'screen routes' });
  const mapEl = h('div', { class: 'map' });
  const sheet = h('div', { class: 'sheet' });
  const back = h('button', { class: 'icon-btn float-back', 'aria-label': 'Back', onclick: () => (history.length > 1 ? history.back() : go('#plan')), html: icons.back });
  root.append(h('div', { class: 'map-wrap' }, mapEl, back), sheet);
  el.append(root);
  createMap(mapEl);

  const select = (id) => { state.routeId = id; state.picks = null; showRoutes(state.routes, id); draw(); };
  onRouteTap(select);

  function draw() {
    sheet.replaceChildren(h('h1', { class: 'h-sm' }, 'Choose a route'));
    const list = h('div', { class: 'list', role: 'radiogroup' });
    for (const r of state.routes) {
      const i = info[r.id], sel = r.id === state.routeId;
      const total = i.plan.feasible ? dur(i.plan.totalMin) : `${dur(r.driveMin)} + charging`;
      list.append(h('button', { class: 'row radio' + (sel ? ' on' : ''), role: 'radio', 'aria-checked': sel, onclick: () => select(r.id) },
        h('span', { class: 'dotr' }),
        h('span', { class: 'grow' },
          h('span', { class: 'ttl' }, r.label),
          h('small', {}, `${Math.round(r.km)} km · ${Math.round(r.tollKm)} km toll`),
          h('small', {}, i.plan.feasible ? `${i.plan.stops.length} charging stops · ${i.fast} fast chargers along` : `${i.fast} fast chargers along · not reachable as is`)),
        h('span', { class: 'big-sm' }, total)));
    }
    sheet.append(list);
    const via = h('div', { class: 'block' });
    const drawVia = (open) => {
      via.replaceChildren();
      if (state.via && !open) via.append(h('div', { class: 'row' }, h('span', { class: 'val-line' }, `Via ${short(state.via)}`),
        h('button', { class: 'text-btn accent', onclick: async () => { state.via = null; await refetch(); } }, 'Remove')));
      else if (open) via.append(placeSearch(ctx, { placeholder: 'Place to pass through', fallback: 'Via point', autofocus: true, onPick: async (p) => { state.via = p; await refetch(); } }));
      else via.append(h('button', { class: 'text-btn accent', onclick: () => drawVia(true) }, 'Add a place to pass through'));
    };
    drawVia(false);
    const err = h('div', { class: 'note err', role: 'alert' });
    async function refetch() {
      via.replaceChildren(h('div', { class: 'note' }, 'Updating routes...'));
      try { await fetchAll(ctx); state.picks = null; await render(el.replaceChildren() || el, ctx); } catch (e) { err.textContent = e.message; drawVia(false); }
    }
    sheet.append(via, err, h('div', { class: 'cta' }, h('button', { class: 'btn primary', onclick: () => go('#stops') }, 'Use this route')));
  }
  draw();
  showRoutes(state.routes, state.routeId);
  setTimeout(resizeMap, 50);
}
