import { chargeMinutes } from './car.js';
import { routeProfile, at } from './energy.js';

const STEP = 0.05, EPS = 1e-9;
const profCache = new WeakMap();

function ctxOf(opts) {
  let prof = profCache.get(opts.route);
  if (!prof || prof.factor !== (opts.car.consumptionFactor ?? 1)) {
    prof = { p: routeProfile(opts.route, opts.car), factor: opts.car.consumptionFactor ?? 1 };
    profCache.set(opts.route, prof);
  }
  const p = prof.p;
  const L = opts.route.km || p.km[p.km.length - 1];
  const o = { minChargerSoc: 0.15, minArrivalSoc: 0.2, maxChargeSoc: 0.9, preferKw: 50, ...opts };
  const kwh = (a, b) => at(p, p.kwh, b) - at(p, p.kwh, a);
  const dSoc = (a, b) => kwh(a, b) / o.car.usableKwh;
  const driveMin = (a, b) => at(p, p.min, b) - at(p, p.min, a);
  // km at which SoC (starting at soc from km a) first falls to `floor`
  const kmAt = (a, soc, floor) => {
    const need = (soc - floor) * o.car.usableKwh + at(p, p.kwh, a);
    let lo = a, hi = L;
    if (at(p, p.kwh, hi) <= need) return L;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(p, p.kwh, m) < need) lo = m; else hi = m; }
    return hi;
  };
  return { o, p, L, dSoc, driveMin, kmAt };
}

const kwOf = (c, car) => Math.min(c.maxDcKw ?? 50, car.dcMaxKw);
const levelsAbove = (x, max) => {
  const out = [];
  for (let l = Math.floor(x / STEP + EPS) + 1; l * STEP <= max + EPS; l++) out.push(+(l * STEP).toFixed(4));
  return out;
};
const r4 = (x) => Math.round(x * 10000) / 10000;

function buildResult(cx, stopsRaw, extra = {}) {
  // stopsRaw: [{c, arriveSoc, departSoc}] in order
  const { o, L, driveMin } = cx;
  let extraMin = 0, chargeTotal = 0, prev = 0;
  const stops = [];
  let soc = o.startSoc, lastKm = 0;
  for (const s of stopsRaw) {
    const kw = kwOf(s.c, o.car);
    const cm = chargeMinutes(o.car, s.arriveSoc, s.departSoc, kw) + (o.car.plugMin ?? 2);
    const eta = driveMin(0, s.c.alongKm) + extraMin;
    const dep = eta + s.c.detourMin + cm;
    extraMin += s.c.detourMin + cm;
    chargeTotal += cm;
    stops.push({ id: s.c.id, name: s.c.name, alongKm: s.c.alongKm, arriveSoc: r4(s.arriveSoc), departSoc: r4(s.departSoc), chargeMin: cm, etaMin: eta, departMin: dep, kw });
    soc = s.departSoc; lastKm = s.c.alongKm; prev++;
  }
  const arriveSoc = soc - cx.dSoc(lastKm, L);
  return { stops, arriveSoc: r4(arriveSoc), totalMin: driveMin(0, L) + extraMin, chargeMin: chargeTotal, km: L, ...extra };
}

function attach(res, cx) {
  Object.defineProperty(res, 'ctx', { value: cx, enumerable: false });
  return res;
}

function infeasible(cx, cands) {
  const { o, L, dSoc, kmAt } = cx;
  // reachability sweep with max charging
  const reach = [{ km: 0, soc: o.startSoc }];
  const ok = new Array(cands.length).fill(false);
  for (let j = 0; j < cands.length; j++) {
    for (const r of reach) {
      if (r.km <= cands[j].alongKm && r.soc - dSoc(r.km, cands[j].alongKm) >= o.minChargerSoc - EPS) { ok[j] = true; break; }
    }
    if (ok[j]) reach.push({ km: cands[j].alongKm, soc: o.maxChargeSoc });
  }
  let failKm = 0;
  for (const r of reach) failKm = Math.max(failKm, kmAt(r.km, r.soc, o.minChargerSoc));
  const lastOk = reach.reduce((a, r) => (r.km > a ? r.km : a), 0);
  const reason = failKm >= L
    ? `Cannot reach the destination with at least ${Math.round(o.minArrivalSoc * 100)}% (last usable charger at km ${Math.round(lastOk)})`
    : `Battery would fall below ${Math.round(o.minChargerSoc * 100)}% at km ${Math.round(failKm)} with no reachable charger before it`;
  return attach({ feasible: false, reason, failKm, stops: [], arriveSoc: null, totalMin: null, chargeMin: null, km: L }, cx);
}

function dpSuggest(cx, cands, minGain = 0.1) {
  const { o, L, dSoc, driveMin } = cx;
  const n = cands.length;
  const levels = Math.round(1 / STEP) + 1;
  const idx = (s) => Math.round(s / STEP);
  // g[j][level] = {t, from:[i, level] | null}
  const g = cands.map(() => new Array(levels).fill(null));
  const startNode = { km: 0, soc: o.startSoc, t: 0 };
  const relax = (j, fromKm, fromSoc, t0, back) => {
    const c = cands[j];
    const arr = fromSoc - dSoc(fromKm, c.alongKm);
    if (arr < o.minChargerSoc - EPS) return;
    const kw = kwOf(c, o.car);
    for (const s of levelsAbove(Math.max(arr, 0), o.maxChargeSoc)) {
      if (s - arr < minGain - EPS) continue;
      const t = t0 + c.detourMin + (o.car.plugMin ?? 2) + (o.car.stopPenaltyMin ?? 0) + chargeMinutes(o.car, arr, s, kw);
      const cell = g[j][idx(s)];
      if (!cell || t < cell.t) g[j][idx(s)] = { t, from: back, arr };
    }
  };
  for (let j = 0; j < n; j++) {
    relax(j, 0, o.startSoc, 0, null);
    for (let i = 0; i < j; i++) {
      if (cands[j].alongKm - cands[i].alongKm > 600) continue;
      for (let l = 0; l < levels; l++) {
        const cell = g[i][l];
        if (cell) relax(j, cands[i].alongKm, l * STEP, cell.t, [i, l]);
      }
    }
  }
  let best = null;
  // direct
  if (o.startSoc - dSoc(0, L) >= o.minArrivalSoc - EPS) best = { t: 0, back: null, direct: true };
  for (let i = 0; i < n; i++) for (let l = 0; l < levels; l++) {
    const cell = g[i][l];
    if (!cell) continue;
    if (l * STEP - dSoc(cands[i].alongKm, L) >= o.minArrivalSoc - EPS && (!best || cell.t < best.t)) best = { t: cell.t, back: [i, l] };
  }
  if (!best) return null;
  const chain = [];
  let b = best.back;
  while (b) { const cell = g[b[0]][b[1]]; chain.unshift({ c: cands[b[0]], arriveSoc: cell.arr, departSoc: b[1] * STEP }); b = cell.from; }
  return buildResult(cx, chain, { feasible: true });
}

export function suggest(opts) {
  const cx = ctxOf(opts);
  const all = [...opts.candidates].sort((a, b) => a.alongKm - b.alongKm);
  const isPref = (c) => kwOf(c, cx.o.car) >= cx.o.preferKw;
  // Tiers: on-toll+fast, on-toll any, then allow off-toll (fast first, then any).
  const tiers = [all.filter((c) => isPref(c) && !c.offToll), all.filter((c) => !c.offToll), all.filter(isPref), all];
  let r = null, prevLen = -1;
  for (const t of tiers) {
    if (t.length === prevLen) continue;
    prevLen = t.length;
    r = dpSuggest(cx, t);
    if (r) break;
  }
  if (!r) r = dpSuggest(cx, all, 0); // last resort: allow short top-ups
  return r ? attach(r, cx) : infeasible(cx, all);
}

export function evaluate(opts, pickedIds) {
  const cx = ctxOf(opts);
  const { o, L, dSoc, driveMin, kmAt } = cx;
  const byId = new Map(opts.candidates.map((c) => [c.id, c]));
  const picks = pickedIds.map((id) => byId.get(id)).filter(Boolean).sort((a, b) => a.alongKm - b.alongKm);
  const warnings = [];
  // Forward Pareto DP over picks: states {soc(depart), t, back}
  let states = [{ soc: o.startSoc, t: 0, back: null, km: 0 }];
  const layers = [];
  let fail = false;
  for (const c of picks) {
    const kw = kwOf(c, o.car);
    const next = [];
    for (const st of states) {
      const arr = st.soc - dSoc(st.km, c.alongKm);
      if (arr < o.minChargerSoc - EPS) continue;
      const base = st.t + c.detourMin + (o.car.plugMin ?? 2);
      next.push({ soc: arr, arr, t: base, back: st, c, km: c.alongKm });
      for (const s of levelsAbove(arr, o.maxChargeSoc)) next.push({ soc: s, arr, t: base + chargeMinutes(o.car, arr, s, kw), back: st, c, km: c.alongKm });
    }
    if (!next.length) { fail = true; break; }
    next.sort((a, b) => a.t - b.t || b.soc - a.soc);
    const par = []; let top = -1;
    for (const s of next) if (s.soc > top + EPS) { par.push(s); top = s.soc; }
    states = par;
    layers.push(par);
  }
  let chosen = null;
  if (!fail) {
    chosen = states.filter((s) => s.soc - dSoc(s.km, L) >= o.minArrivalSoc - EPS).sort((a, b) => a.t - b.t)[0] || null;
  }
  let raw = [];
  let feasible = true;
  if (chosen) {
    for (let s = chosen; s && s.c; s = s.back) raw.unshift({ c: s.c, arriveSoc: s.arr, departSoc: s.soc });
  } else {
    feasible = false;
    // fallback: charge to max at each pick, flag problems
    let soc = o.startSoc, km = 0;
    raw = [];
    for (const c of picks) {
      const arr = soc - dSoc(km, c.alongKm);
      const dep = Math.max(arr, o.maxChargeSoc);
      if (arr < o.minChargerSoc - EPS) warnings.push(`You'd reach ${c.name} (km ${Math.round(c.alongKm)}) with ${Math.max(0, Math.round(arr * 100))}%`);
      if (arr < o.minChargerSoc - EPS) warnings.push(`Add a stop before km ${Math.round(kmAt(km, soc, o.minChargerSoc))}`);
      raw.push({ c, arriveSoc: arr, departSoc: dep });
      soc = dep; km = c.alongKm;
    }
    const arrEnd = soc - dSoc(km, L);
    if (arrEnd < o.minArrivalSoc - EPS) {
      warnings.push(`You'd reach the destination with ${Math.max(0, Math.round(arrEnd * 100))}%`);
      if (arrEnd < o.minChargerSoc - EPS || true) warnings.push(`Add a stop before km ${Math.round(kmAt(km, soc, o.minArrivalSoc))}`);
    }
  }
  const res = buildResult(cx, raw, { feasible });
  res.warnings = warnings;
  if (!feasible && !warnings.length) res.warnings.push('This set of stops does not keep the trip feasible');
  // per-candidate arrival SoC given the picks before it
  res.perCandidate = [...opts.candidates].sort((a, b) => a.alongKm - b.alongKm).map((c) => {
    let soc = o.startSoc, km = 0;
    for (const s of res.stops) { if (s.alongKm < c.alongKm - EPS) { soc = s.departSoc; km = s.alongKm; } }
    const arriveSoc = soc - dSoc(km, c.alongKm);
    return { id: c.id, alongKm: c.alongKm, arriveSoc: r4(arriveSoc), reachable: arriveSoc >= o.minChargerSoc - EPS };
  });
  return attach(res, cx);
}

export function backupFor(stop, candidates, plan, opts) {
  const o = opts || plan.ctx?.o;
  if (!o) throw new Error('backupFor needs opts or a plan from suggest/evaluate');
  const ids = plan.stops.map((s) => s.id);
  const pos = ids.indexOf(stop.id);
  const full = { ...o, candidates: opts?.candidates || o.candidates || candidates };
  const pool = candidates
    .filter((c) => c.id !== stop.id && !ids.includes(c.id) && c.dcCcs2 && Math.abs(c.alongKm - stop.alongKm) <= 40)
    .sort((a, b) => Math.abs(a.alongKm - stop.alongKm) - Math.abs(b.alongKm - stop.alongKm));
  const ev = { ...full, candidates: [...new Map([...(full.candidates || []), ...candidates].map((c) => [c.id, c])).values()] };
  for (const c of pool) {
    const picks = ids.slice(); picks[pos] = c.id;
    const r = evaluate(ev, picks);
    if (!r.feasible) continue;
    const s = r.stops.find((x) => x.id === c.id);
    if (!s || s.arriveSoc < o.minChargerSoc - EPS) continue;
    return { ...c, arriveSoc: s.arriveSoc, deltaMin: r.totalMin - plan.totalMin };
  }
  return null;
}
