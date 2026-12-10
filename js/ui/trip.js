import { h, icons, pct, dur, clock, short, topbar, loadTrip, evaluate, askBattery, getPosition, fetchAll } from './util.js';
import { backupFor } from '../planner.js';
import { googleMapsUrl } from '../maps.js';

export async function render(el, ctx) {
  const { state, store, go } = ctx;
  const t = await loadTrip(ctx);
  if (!t) return;
  const { cands, opts } = t;
  const plan = evaluate(opts, state.picks);
  state.plan = plan;
  const byId = new Map(cands.map((c) => [c.id, c]));
  const now = new Date();
  const root = h('div', { class: 'screen pad' });
  root.append(topbar(ctx, { back: '#stops' }), h('h1', {}, `${short(state.from)} → ${short(state.to)}`));
  root.append(h('div', { class: 'stats' },
    ...[['Total', plan.totalMin != null ? dur(plan.totalMin) : '-'], ['Charging', dur(plan.chargeMin || 0)], ['On arrival', plan.arriveSoc != null ? pct(Math.max(0, plan.arriveSoc)) : '-']]
      .map(([l, v]) => h('div', {}, h('div', { class: 'stat' }, v), h('small', {}, l)))));
  if (!plan.feasible) (plan.warnings || []).forEach((w) => root.append(h('div', { class: 'note err' }, w)));

  const tl = h('div', { class: 'timeline' });
  const item = (time, kind, body) => h('div', { class: 'tl ' + kind }, h('span', { class: 'time' }, time), h('span', { class: 'rail' }, h('i')), h('div', { class: 'tl-b' }, body));
  tl.append(item(clock(0, now), 'start', [h('div', { class: 'ttl' }, state.from.label), h('small', {}, `Leave with ${pct(state.startSoc)}`)]));
  const backups = [];
  for (const s of plan.stops) {
    const sub = h('small', {}, `${Math.round(s.kw)} kW`);
    backups.push([s, sub]);
    tl.append(item(clock(s.etaMin, now), 'stop', [
      h('div', { class: 'ttl-row' }, h('a', { class: 'ttl', href: `#charger/${encodeURIComponent(s.id)}` }, s.name), h('a', { class: 'text-btn accent', href: '#stops' }, 'Change')),
      h('small', {}, `arrive ${pct(s.arriveSoc)} → charge to ${pct(s.departSoc)} · ${Math.round(s.chargeMin)} min`), sub]));
  }
  tl.append(item(clock(plan.totalMin || 0, now), 'end', [h('div', { class: 'ttl' }, state.to.label), h('small', {}, `Arrive with ${plan.arriveSoc != null ? pct(Math.max(0, plan.arriveSoc)) : '-'}`)]));
  root.append(tl);
  setTimeout(() => {
    for (const [s, sub] of backups) {
      try { const b = backupFor(s, cands, plan, opts); if (b) sub.textContent += ` · backup ${b.name}`; } catch { /* optional */ }
    }
  }, 30);

  const err = h('div', { class: 'note err', role: 'alert' });
  const saveBtn = h('button', { class: 'btn secondary', onclick: () => {
    store.saveTrip({ id: Date.now().toString(36), savedAt: Date.now(), from: state.from, to: state.to, via: state.via, routeId: state.routeId, picks: [...state.picks], startSoc: state.startSoc });
    saveBtn.textContent = 'Saved'; saveBtn.disabled = true;
  } }, 'Save');
  const stopsLL = plan.stops.map((s) => byId.get(s.id)).filter(Boolean).map((c) => ({ lat: c.lat, lon: c.lon }));
  root.append(err, h('div', { class: 'btns' },
    h('a', { class: 'btn primary', target: '_blank', rel: 'noopener', href: googleMapsUrl(state.from, state.to, stopsLL) }, 'Open in Google Maps'),
    h('button', { class: 'btn secondary', onclick: async () => {
      err.textContent = '';
      const soc = await askBattery(state.startSoc);
      if (soc == null) return;
      try {
        const pos = await getPosition();
        state.startSoc = soc; state.from = pos; state.picks = null;
        await fetchAll(ctx, pos);
        go('#stops');
      } catch (e) { err.textContent = e.message; }
    } }, 'Re-plan'),
    saveBtn));
  el.append(root);
}
