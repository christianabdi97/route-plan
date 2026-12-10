import { h, icons, pct, dur, short, topbar, loadTrip, evaluate } from './util.js';
import { createMap, showRoutes, showChargers, fitVisible, onPinTap, resizeMap } from './map.js';

const KEY = 'rp.stopsFilters';
const CHIPS = [['battery', 'Battery'], ['fast', 'Fast 50+ kW'], ['rest', 'Rest areas'], ['fav', 'Favourites']];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const loadF = () => { try { return { ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return {}; } };
const saveF = (f) => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* memory only */ } };
const isRest = (c) => !!c.restArea || /rest\s*area/i.test(c.name || '');
const onRoute = (c) => (isRest(c) && c.side === 'same') || c.offKm <= 0.3;

export async function render(el, ctx) {
  const { state, store, go } = ctx;
  const t = await loadTrip(ctx);
  if (!t) return;
  const { route, cands, opts, suggested } = t;
  const minC = store.getSettings().minChargerSoc;
  const filters = loadF();
  const rng = () => ({ min: filters.min ?? minC, max: filters.max ?? 0.6 });
  let panelOpen = false;
  const panel = h('div', { class: 'fpanel', hidden: true });
  const noNeed = suggested.size === 0 ? evaluate(opts, []) : null;
  const noNeedOk = noNeed && noNeed.feasible;

  const root = h('div', { class: 'screen stops' });
  const body = h('div', { class: 'scroll' });
  const foot = h('footer', { class: 'foot' });
  const mapEl = h('div', { class: 'map full' });
  const chipRow = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filters' });
  const countEl = h('div', { class: 'count' });
  let refit = false;
  const listEl = h('div', { class: 'list', id: 'rows' });
  let mapMode = false, mapReady = false, plan;
  const toggle = h('button', { class: 'link-btn', onclick: () => {
    mapMode = !mapMode; draw();
    if (mapMode && !mapReady) { createMap(mapEl); showRoutes([route], route.id); mapReady = true; onPinTap(tick); }
    refit = true; setTimeout(() => { resizeMap(); update(); }, 50);
  } });
  root.append(topbar(ctx, { back: '#routes', right: toggle }), h('h1', { class: 'pad-x' }, 'Pick charging stops'), chipRow, panel, countEl, body, foot);
  el.append(root);

  const tick = (id) => {
    const i = state.picks.indexOf(id);
    if (i >= 0) state.picks.splice(i, 1);
    else { const pc = plan.perCandidate.find((x) => x.id === id); if (!pc || !pc.reachable) { update(); return; } state.picks.push(id); }
    update();
  };
  const drawChips = () => {
    const { min, max } = rng();
    chipRow.innerHTML = CHIPS.map(([k, l]) => `<button type="button" class="chip${filters[k] ? ' on' : ''}" data-chip="${k}" aria-pressed="${!!filters[k]}">${k === 'battery' ? `Battery ${Math.round(min * 100)}–${Math.round(max * 100)}%` : l}</button>`).join('');
    panel.hidden = !(panelOpen && filters.battery);
    if (!panel.hidden) {
      const st = (lbl, k, v) => `<div class="row"><span class="lbl">${lbl}</span><div class="stepper"><button type="button" class="icon-btn" data-step="${k}:-1" aria-label="Lower ${lbl}">${icons.minus}</button><span class="val">${Math.round(v * 100)}%</span><button type="button" class="icon-btn" data-step="${k}:1" aria-label="Raise ${lbl}">${icons.plus}</button></div></div>`;
      panel.innerHTML = `<div class="cap">Arrive between</div>${st('Min', 'min', min)}${st('Max', 'max', max)}<div class="prow"><button type="button" class="text-btn" data-done>Done</button><button type="button" class="text-btn" data-off>Turn off</button></div>`;
    }
  };
  panel.addEventListener('click', (e) => {
    if (e.target.closest('[data-done]')) { panelOpen = false; return drawChips(); }
    if (e.target.closest('[data-off]')) { panelOpen = false; filters.battery = false; saveF(filters); drawChips(); refit = true; return update(); }
    const b = e.target.closest('[data-step]'); if (!b) return;
    const [k, d] = b.dataset.step.split(':'); const v = rng(); const q = (x) => Math.round(x * 100) / 100;
    if (k === 'min') filters.min = Math.min(q(v.max - 0.05), Math.max(0.05, Math.min(0.9, q(v.min + d * 0.05))));
    else filters.max = Math.max(q(v.min + 0.05), Math.max(0.1, Math.min(1, q(v.max + d * 0.05))));
    filters.min = rng().min; filters.max = rng().max; saveF(filters); drawChips(); refit = true; update();
  });
  chipRow.addEventListener('click', (e) => {
    const b = e.target.closest('[data-chip]'); if (!b) return;
    const k = b.dataset.chip;
    if (k === 'battery' && filters.battery) { panelOpen = !panelOpen; return drawChips(); }
    filters[k] = !filters[k]; if (k === 'battery') panelOpen = false; saveF(filters); drawChips(); refit = true; update();
  });
  listEl.addEventListener('change', (e) => { const id = e.target.dataset && e.target.dataset.id; if (id) tick(id); });
  listEl.addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) { for (const [k] of CHIPS) filters[k] = false; saveF(filters); drawChips(); refit = true; update(); } });

  const rowHtml = (c, p, on) => {
    const off = !on && !p.reachable;
    const rep = store.getReport ? store.getReport(c.id) : null;
    const meta = [`${Math.round(c.maxDcKw || 0)} kW`, 'CCS2', suggested.has(c.id) ? 'Suggested' : null, store.isFav(c.id) ? 'Favourite' : null].filter(Boolean).join(' · ');
    const near = !onRoute(c) ? `<small>+${Math.round(c.detourMin)} min detour${c.offToll ? ' · exit toll' : ''}</small>` : '';
    return `<label class="row srow${off ? ' off' : ''}${rep ? ' dim' : ''}"><input type="checkbox" data-id="${esc(c.id)}" aria-label="${esc(c.name)}"${on ? ' checked' : ''}${off ? ' disabled' : ''}>` +
      `<span class="km"><b>${Math.round(c.alongKm)}</b><small>km</small></span><span class="grow"><span class="ttl">${esc(c.name)}</span><small>${esc(meta)}</small>${near}` +
      `${rep ? `<small class="warn">Reported ${esc(rep.kind)}</small>` : ''}</span><span class="arr">${off ? `Below ${Math.round(minC * 100)}%` : `arrive ${pct(Math.max(0, p.arriveSoc))}`}</span></label>`;
  };

  function draw() {
    toggle.replaceChildren(h('span', { html: mapMode ? icons.list : icons.map }), mapMode ? 'List' : 'Map');
    drawChips();
    body.replaceChildren(mapMode ? mapEl : listEl);
    if (!mapMode) update();
  }
  function update() {
    const t0 = performance.now();
    plan = evaluate(opts, state.picks);
    state.plan = plan;
    const per = new Map(plan.perCandidate.map((p) => [p.id, p]));
    const picked = new Set(state.picks);
    const shown = cands.filter((c) => picked.has(c.id) || (
      (!filters.battery || (per.get(c.id).arriveSoc >= rng().min - 1e-6 && per.get(c.id).arriveSoc <= rng().max + 1e-6)) &&
      (!filters.fast || (c.maxDcKw || 0) >= 50) && (!filters.rest || isRest(c)) && (!filters.fav || store.isFav(c.id))));
    countEl.textContent = `${shown.length} of ${cands.length} chargers`;
    if (mapMode) {
      showChargers(shown, { picked: state.picks, usable: (c) => per.get(c.id)?.reachable });
      if (refit) fitVisible(shown);
    } else {
      const group = (title, arr) => arr.length ? `<div class="grp"><span>${title}</span><span>${arr.length}</span></div>` + arr.map((c) => rowHtml(c, per.get(c.id), picked.has(c.id))).join('') : '';
      const on = shown.filter(onRoute), near = shown.filter((c) => !onRoute(c));
      listEl.innerHTML =
        (noNeedOk ? `<div class="calm">No charging needed. You arrive with ${pct(Math.max(0, noNeed.arriveSoc))}.</div>` : '') +
        (shown.length ? group('On the route', on) + group('Near the route', near)
          : `<div class="empty">No chargers match these filters. <button type="button" class="text-btn accent" data-clear>Clear filters</button></div>`);
    }
    foot.replaceChildren(
      h('div', { class: 'foot-top' },
        h('span', {}, plan.totalMin != null ? `${plan.stops.length} stops · ${dur(plan.totalMin)}` : `${plan.stops.length} stops`),
        h('span', { class: 'sub' }, `Arrive ${short(state.to)} ${plan.arriveSoc != null ? pct(Math.max(0, plan.arriveSoc)) : ''}`)),
      ...(plan.warnings || []).slice(0, 2).map((w) => h('div', { class: 'note' }, w)),
      h('button', { class: 'btn primary', disabled: !plan.feasible, onclick: () => go('#trip') }, 'Show trip plan'));
    refit = false;
    state.lastEvalMs = performance.now() - t0;
  }
  drawChips();
  draw();
}
