// Local persistence. Everything is stored under the `rp.` prefix in localStorage.
// Every access is wrapped in try/catch and mirrored to an in-memory fallback,
// so the app keeps working when storage is blocked (private mode, quota, etc.).

const PFX = 'rp.';
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIP_CAP = 50;

const DEFAULTS = {
  orsKey: '',
  usableKwh: 41,
  consumptionFactor: 1,
  minChargerSoc: 0.15,
  minArrivalSoc: 0.20,
  theme: 'auto',
};

const mem = new Map();

function rawGet(key) {
  try {
    return localStorage.getItem(PFX + key);
  } catch {
    return mem.has(PFX + key) ? mem.get(PFX + key) : null;
  }
}

function rawSet(key, value) {
  mem.set(PFX + key, value);
  try {
    localStorage.setItem(PFX + key, value);
  } catch {
    /* fall back to memory only */
  }
}

function rawRemove(key) {
  mem.delete(PFX + key);
  try {
    localStorage.removeItem(PFX + key);
  } catch {
    /* ignore */
  }
}

function readJson(key, fallback) {
  const raw = rawGet(key);
  if (raw === null) return fallback;
  try {
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function readList(key) {
  const v = readJson(key, []);
  return Array.isArray(v) ? v : [];
}

function readMap(key) {
  const v = readJson(key, {});
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function writeJson(key, value) {
  rawSet(key, JSON.stringify(value));
}

// ---- settings ----

export function getSettings() {
  return { ...DEFAULTS, ...readMap('settings') };
}

export function setSettings(patch = {}) {
  const next = { ...getSettings(), ...patch };
  writeJson('settings', next);
  return next;
}

// ---- notes: { [id]: {text, date} } ----

function notesMap() {
  return readMap('notes');
}

export function getNote(id) {
  return notesMap()[id] ?? null;
}

export function setNote(id, text) {
  const notes = notesMap();
  const clean = String(text ?? '').trim();
  if (!clean) {
    delete notes[id];
  } else {
    const d = new Date();
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    notes[id] = { text: clean, date };
  }
  writeJson('notes', notes);
  return notes[id] ?? null;
}

// ---- favourites: array of ids ----

function favList() {
  return readList('favs');
}

export function isFav(id) {
  return favList().includes(id);
}

export function toggleFav(id) {
  const list = favList();
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1);
  else list.push(id);
  writeJson('favs', list);
  return i < 0; // true when now a favourite
}

// ---- reports: { [id]: {kind, at} }, valid for 24h ----

export function report(id, kind) {
  const all = readMap('reports');
  all[id] = { kind: kind === 'busy' ? 'busy' : 'broken', at: Date.now() };
  writeJson('reports', all);
}

export function getReport(id) {
  const r = readMap('reports')[id];
  if (!r || Date.now() - r.at >= DAY_MS) return null;
  return r;
}

export function isReported(id) {
  return getReport(id) !== null;
}

// ---- saved trips: [{id, savedAt, from, to, via, routeId, picks, startSoc}] ----

export function listTrips() {
  return readList('trips').slice().sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

export function saveTrip(trip) {
  const list = readList('trips').filter((t) => t && t.id !== trip?.id);
  const saved = {
    ...trip,
    id: trip?.id ?? `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    savedAt: trip?.savedAt ?? Date.now(),
  };
  list.unshift(saved);
  writeJson('trips', list.slice(0, TRIP_CAP));
  return saved;
}

export function deleteTrip(id) {
  const list = readList('trips').filter((t) => t && t.id !== id);
  writeJson('trips', list);
}

// Removes every rp.* key (used by "Clear saved data").
export function clearAll() {
  const keys = new Set([...mem.keys()]);
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PFX)) keys.add(k);
    }
  } catch {
    /* storage unavailable: memory only */
  }
  for (const k of keys) {
    if (k.startsWith(PFX)) rawRemove(k.slice(PFX.length));
  }
}

// ---- chargers: fetched once, cached in memory ----

let chargersPromise = null;

export function loadChargers() {
  if (!chargersPromise) {
    chargersPromise = fetch('data/chargers.json')
      .then((res) => {
        if (!res.ok) throw new Error(`chargers.json HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        chargersPromise = null; // allow a retry after a failure
        throw err;
      });
  }
  return chargersPromise;
}
