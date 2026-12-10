import { h, icons, pct, dur, short, topbar, loadTrip, evaluate } from './util.js';
import { createMap, showRoutes, showChargers, onPinTap, resizeMap } from './map.js';

export async function render(el, ctx) {
  const { state, store, go } = ctx;
  const t = await loadTrip(ctx);
  if (!t) return;
  const { route, cands, opts, suggested } = t;
  const root = h('div', { class: 'screen stops' });
  const body = h('div', { class: 'scroll' });
  const foot = h('footer', { class: 'foot' });
  const mapEl = h('div', { class: 'map full' });
  let mapMode = false, mapReady = false;
  const toggle = h('button', { class: 'link-btn', onclick: () => {
    mapMode = !mapMode; draw();
    if (mapMode && !mapReady) { createMap(mapEl); showRoutes([route], route.id); mapReady = true; onPinTap(tick); }
    setTimeout(resizeMap, 50); if (mapMode) update();
  } });
  root.append(topbar(ctx, { back: '#routes', right: toggle }), h('h1', { class: 'pad-x' }, 'Pick charging stops'), body, foot);
  el.append(root);

  let plan;
  const minC = store.getSettings().minChargerSoc;
  const tick = (id) => {
    const i = state.picks.indexOf(id);
    if (i >= 0) state.picks.splice(i, 1);
    else { const pc = plan.perCandidate.find((x) => x.id === id); if (!pc || !pc.reachable) { update(); return; } state.picks.push(id); }
    update();
  };
  const rowsCache = new Map();
  function rowFor(c) {
    let r = rowsCache.get(c.id);
    if (r) return r;
    const rep = store.getReport ? store.getReport(c.id) : null;
    const tags = [`${Math.round(c.maxDcKw || 0)} kW`, 'CCS2', suggested.has(c.id) ? 'Suggested' : null, store.isFav(c.id) ? 'Favourite' : null].filter(Boolean).join(' · ');
    const cb = h('input', { type: 'checkbox', 'aria-label': c.name, onchange: () => tick(c.id) });
    const arr = h('span', { class: 'arr' });
    const row = h('label', { class: 'row srow' + (rep ? ' dim' : '') }, cb, h('span', { class: 'km' }, h('b', {}, Math.round(c.alongKm)), h('small', {}, 'km')),
      h('span', { class: 'grow' }, h('span', { class: 'ttl' }, c.name), h('small', {}, tags), rep ? h('small', { class: 'warn' }, `Reported ${rep.kind}`) : null), arr);
    r = { row, cb, arr }; rowsCache.set(c.id, r); return r;
  }
  function draw() {
    toggle.replaceChildren(h('span', { html: mapMode ? icons.list : icons.map }), mapMode ? 'List' : 'Map');
    body.replaceChildren(mapMode ? mapEl : h('div', { class: 'list', id: 'rows' }, cands.map((c) => rowFor(c).row)));
    if (!mapMode) update();
  }
  function update() {
    const t0 = performance.now();
    plan = evaluate(opts, state.picks);
    state.plan = plan;
    const per = new Map(plan.perCandidate.map((p) => [p.id, p]));
    if (mapMode) showChargers(cands, { picked: state.picks, usable: (c) => per.get(c.id)?.reachable });
    else {
      for (const c of cands) {
        const p = per.get(c.id), on = state.picks.includes(c.id), r = rowFor(c);
        const off = !on && !p.reachable;
        r.cb.checked = on; r.cb.disabled = off;
        r.row.classList.toggle('off', off);
        r.arr.textContent = off ? `Below ${Math.round(minC * 100)}%` : `arrive ${pct(Math.max(0, p.arriveSoc))}`;
      }
    }
    foot.replaceChildren(
      h('div', { class: 'foot-top' },
        h('span', {}, plan.totalMin != null ? `${plan.stops.length} stops · ${dur(plan.totalMin)}` : `${plan.stops.length} stops`),
        h('span', { class: 'sub' }, `Arrive ${short(state.to)} ${plan.arriveSoc != null ? pct(Math.max(0, plan.arriveSoc)) : ''}`)),
      ...(plan.warnings || []).slice(0, 2).map((w) => h('div', { class: 'note' }, w)),
      h('button', { class: 'btn primary', disabled: !plan.feasible, onclick: () => go('#trip') }, 'Show trip plan'));
    state.lastEvalMs = performance.now() - t0;
  }
  draw();
}
