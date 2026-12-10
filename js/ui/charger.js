import {
  loadChargers, getNote, setNote, isFav, toggleFav, report, getReport, isReported,
} from '../store.js';

const CSS = `
.b-ch{padding:0 24px 40px;max-width:480px;margin:0 auto;color:var(--ink)}
.b-top{display:flex;align-items:center;height:56px;padding-top:env(safe-area-inset-top)}
.b-iconbtn{width:44px;height:44px;display:grid;place-items:center;background:none;border:0;color:var(--ink);cursor:pointer;border-radius:12px;padding:0}
.b-ch h1{font-size:28px;font-weight:600;letter-spacing:-.02em;margin:8px 0 4px;line-height:1.2}
.b-meta{font-size:14px;color:var(--sub);line-height:1.5}
.b-stats{display:grid;grid-template-columns:repeat(3,1fr);border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin:20px 0 0}
.b-stat{padding:14px 0 12px;border-right:1px solid var(--line)}
.b-stat:last-child{border-right:0}
.b-stat .b-num{font-size:36px;font-weight:300;line-height:1.05;letter-spacing:-.02em}
.b-stat .b-num small{font-size:14px;font-weight:400;color:var(--sub);margin-left:2px}
.b-stat .b-cap{font-size:12px;color:var(--sub);margin-top:4px}
.b-sec{font-size:13px;color:var(--sub);font-weight:500;margin:28px 0 8px;text-transform:uppercase;letter-spacing:.06em}
.b-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:10px 0;border-bottom:1px solid var(--line)}
.b-note{font-size:16px;line-height:1.5;white-space:pre-wrap;margin:0}
.b-sub{font-size:13px;color:var(--sub)}
.b-ta{font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px 12px;width:100%;box-sizing:border-box;min-height:88px;resize:vertical}
.b-btn{font:inherit;font-size:16px;font-weight:500;min-height:54px;padding:0 16px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box;width:100%}
.b-btn.b-pri{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.b-link{font:inherit;font-size:15px;color:var(--accent);background:none;border:0;padding:8px 0;min-height:44px;cursor:pointer}
.b-row-btn{font:inherit;font-size:16px;color:var(--ink);background:none;border:0;padding:0;min-height:44px;cursor:pointer;text-align:left;flex:1}
.b-check{width:24px;height:24px;border:1.5px solid var(--line);border-radius:6px;display:grid;place-items:center;flex:none}
.b-check[aria-checked=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.b-alt{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;border-bottom:1px solid var(--line);text-decoration:none;color:var(--ink)}
.b-alt .b-n{font-size:16px}
.b-alt .b-d{font-size:13px;color:var(--sub)}
.b-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
.b-foot{font-size:12px;color:var(--sub);margin-top:28px;line-height:1.5}
.b-empty{padding:40px 0;color:var(--sub)}
@media (prefers-reduced-motion:reduce){.b-ch *{transition:none!important}}
`;

const ICON = {
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
};

function ensureStyle() {
  if (document.getElementById('b-charger-style')) return;
  const s = document.createElement('style');
  s.id = 'b-charger-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function idFromHash() {
  const m = /^#charger\/(.+)$/.exec(location.hash);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function fmtPrice(v) {
  if (v == null || v === '') return '—';
  return `Rp ${Number(v).toLocaleString('id-ID')}`;
}

function maxKw(c) {
  return c.maxDcKw ?? c.maxAcKw ?? null;
}

function connectorCount(c) {
  if (Array.isArray(c.connectors) && c.connectors.length) {
    return c.connectors.reduce((n, x) => n + (Number(x.count) || 1), 0);
  }
  return null;
}

function connectorTypes(c) {
  if (!Array.isArray(c.connectors)) return '';
  return [...new Set(c.connectors.map((x) => x.type))].join(' · ');
}

// Candidates may be charger records, or wrappers holding one under `charger`, or bare ids.
function normalizeCandidate(item, byId) {
  if (typeof item === 'string') return byId.get(item) ?? null;
  if (item && item.charger) item = item.charger;
  if (!item) return null;
  return byId.get(item.id) ?? (item.lat != null ? item : null);
}

function alternativesFor(charger, candidates, all) {
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const byId = new Map(all.map((c) => [c.id, c]));
  const seen = new Set([charger.id]);
  const pool = [];
  for (const item of candidates) {
    const c = normalizeCandidate(item, byId);
    if (!c || seen.has(c.id) || c.lat == null) continue;
    seen.add(c.id);
    if (isReported(c.id)) continue;
    pool.push({
      c,
      d: haversineKm(charger.lat, charger.lon, c.lat, c.lon),
    });
  }
  pool.sort((a, b) => a.d - b.d);
  return pool.slice(0, 2);
}

export async function render(el, ctx) {
  ensureStyle();
  const id = idFromHash();
  const back = () => (history.length > 1 ? history.back() : ctx.go('#plan'));

  el.innerHTML = `
    <div class="b-ch">
      <div class="b-top"><button class="b-iconbtn" data-b="back" aria-label="Back">${ICON.back}</button></div>
      <div class="b-empty">Loading…</div>
    </div>`;
  el.querySelector('[data-b="back"]').addEventListener('click', back);

  let all;
  try {
    all = await loadChargers();
  } catch {
    if (!stillHere(id)) return;
    el.querySelector('.b-empty').textContent = 'Could not load charger data. Check your connection and try again.';
    return;
  }
  if (!stillHere(id)) return;

  const charger = all.find((c) => c.id === id);
  if (!charger) {
    el.querySelector('.b-empty').textContent = 'Charger not found.';
    return;
  }

  const stat = (num, unit, cap) => `
    <div class="b-stat">
      <div class="b-num">${num}${unit ? `<small>${unit}</small>` : ''}</div>
      <div class="b-cap">${cap}</div>
    </div>`;

  const kw = maxKw(charger);
  const conns = connectorCount(charger);
  const area = charger.province || '';
  const meta = [charger.operator, area, charger.hours].filter(Boolean).map(esc).join(' · ');

  const alts = alternativesFor(charger, ctx.state?.candidates, all);

  el.innerHTML = `
  <div class="b-ch">
    <div class="b-top"><button class="b-iconbtn" data-b="back" aria-label="Back">${ICON.back}</button></div>
    <h1>${esc(charger.name)}</h1>
    <div class="b-meta">${meta || '&nbsp;'}</div>
    ${charger.address ? `<div class="b-meta">${esc(charger.address)}</div>` : ''}

    <div class="b-stats">
      ${stat(kw ?? '—', kw != null ? ' kW' : '', 'max power')}
      ${stat(conns ?? '—', '', connectorTypes(charger) || 'connectors')}
      ${stat(charger.pricePerKwh != null ? esc(Number(charger.pricePerKwh).toLocaleString('id-ID')) : '—', '', 'Rp per kWh')}
    </div>

    <div class="b-sec">Your note</div>
    <div data-b="note"></div>

    ${alts ? `
    <div class="b-sec">If it's broken or busy</div>
    <div>
      ${alts.length ? alts.map(({ c, d }) => `
        <a class="b-alt" href="#charger/${encodeURIComponent(c.id)}">
          <div><div class="b-n">${esc(c.name)}</div>
          <div class="b-d">${c.maxDcKw != null ? c.maxDcKw + ' kW · ' : ''}${d.toFixed(1)} km from this charger</div></div>
          <span aria-hidden="true">›</span>
        </a>`).join('') : '<div class="b-sub" style="padding:12px 0">No other chargers on this route are available.</div>'}
    </div>` : ''}

    <div class="b-sec">Actions</div>
    <div class="b-row" style="border-bottom:0;padding-bottom:0">
      <div class="b-pair" style="width:100%">
        <button class="b-btn" data-b="report">Report</button>
        <a class="b-btn b-pri" data-b="nav" target="_blank" rel="noopener"
          href="https://www.google.com/maps/dir/?api=1&destination=${charger.lat},${charger.lon}&travelmode=driving">Navigate here</a>
      </div>
    </div>
    <div data-b="reportbox"></div>
    <div class="b-row" style="margin-top:8px">
      <button class="b-row-btn" data-b="fav" aria-pressed="false" style="display:flex;align-items:center;gap:12px">
        <span class="b-check" data-b="favbox" aria-hidden="true"></span>Favourite charger
      </button>
    </div>

    <div class="b-foot">Data: Open Charge Map, verified ${esc(fmtDate(charger.lastVerified)) || 'unknown'}.</div>
  </div>`;

  el.querySelector('[data-b="back"]').addEventListener('click', back);

  // Note
  const noteHost = el.querySelector('[data-b="note"]');
  const renderNote = () => {
    const n = getNote(charger.id);
    noteHost.innerHTML = `
      ${n ? `<p class="b-note">${esc(n.text)}</p><div class="b-sub" style="margin-top:4px">Saved ${esc(fmtDate(n.date))}</div>`
          : '<div class="b-sub">No note yet.</div>'}
      <button class="b-link" data-b="edit-note">${n ? 'Edit note' : 'Add note'}</button>`;
    noteHost.querySelector('[data-b="edit-note"]').addEventListener('click', editNote);
  };
  const editNote = () => {
    const n = getNote(charger.id);
    noteHost.innerHTML = `
      <textarea class="b-ta" aria-label="Your note" maxlength="500" placeholder="e.g. Only one stall works, cafe nearby">${esc(n?.text ?? '')}</textarea>
      <div class="b-pair" style="margin-top:8px">
        <button class="b-btn" data-b="cancel-note">Cancel</button>
        <button class="b-btn b-pri" data-b="save-note">Save</button>
      </div>`;
    noteHost.querySelector('[data-b="cancel-note"]').addEventListener('click', renderNote);
    noteHost.querySelector('[data-b="save-note"]').addEventListener('click', () => {
      setNote(charger.id, noteHost.querySelector('textarea').value);
      renderNote();
    });
  };
  renderNote();

  // Report
  const repBox = el.querySelector('[data-b="reportbox"]');
  const renderReportState = () => {
    const r = getReport(charger.id);
    if (r) {
      repBox.innerHTML = `<div class="b-sub" style="padding:10px 0">Reported ${r.kind === 'busy' ? 'busy' : 'broken'} (shown for 24 hours).</div>`;
    } else {
      repBox.innerHTML = '';
    }
  };
  renderReportState();
  el.querySelector('[data-b="report"]').addEventListener('click', () => {
    repBox.innerHTML = `
      <div class="b-pair" style="padding:10px 0">
        <button class="b-btn" data-b="rep-broken">Broken</button>
        <button class="b-btn" data-b="rep-busy">Busy</button>
      </div>`;
    repBox.querySelector('[data-b="rep-broken"]').addEventListener('click', () => {
      report(charger.id, 'broken');
      renderReportState();
    });
    repBox.querySelector('[data-b="rep-busy"]').addEventListener('click', () => {
      report(charger.id, 'busy');
      renderReportState();
    });
  });

  // Favourite
  const favBtn = el.querySelector('[data-b="fav"]');
  const favBox = el.querySelector('[data-b="favbox"]');
  const paintFav = () => {
    const on = isFav(charger.id);
    favBtn.setAttribute('aria-pressed', String(on));
    favBox.setAttribute('aria-checked', String(on));
    favBox.innerHTML = on ? ICON.check : '';
  };
  paintFav();
  favBtn.addEventListener('click', () => {
    toggleFav(charger.id);
    paintFav();
  });

  // Guard against a late async render after the user has navigated away.
  function stillHere(expectedId) {
    return el.isConnected && idFromHash() === expectedId;
  }
}
