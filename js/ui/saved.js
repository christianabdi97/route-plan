import { listTrips, deleteTrip } from '../store.js';

const CSS = `
.b-sv{padding:0 24px 40px;max-width:480px;margin:0 auto;color:var(--ink)}
.b-top{display:flex;align-items:center;height:56px;padding-top:env(safe-area-inset-top)}
.b-iconbtn{width:44px;height:44px;display:grid;place-items:center;background:none;border:0;color:var(--ink);cursor:pointer;border-radius:12px;padding:0}
.b-sv h1{font-size:28px;font-weight:600;letter-spacing:-.02em;margin:8px 0 8px}
.b-item{display:flex;align-items:center;gap:12px;padding:14px 0;border-bottom:1px solid var(--line)}
.b-open{flex:1;min-width:0;font:inherit;text-align:left;background:none;border:0;padding:0;color:var(--ink);cursor:pointer;min-height:44px}
.b-title{font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.b-meta{font-size:13px;color:var(--sub);margin-top:2px}
.b-del{font:inherit;font-size:15px;color:var(--sub);background:none;border:0;min-height:44px;padding:0 4px;cursor:pointer}
.b-empty{padding:40px 0;color:var(--sub);font-size:16px;line-height:1.5}
.b-empty a{color:var(--accent)}
@media (prefers-reduced-motion:reduce){.b-sv *{transition:none!important}}
`;

const BACK_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';

function ensureStyle() {
  if (document.getElementById('b-saved-style')) return;
  const s = document.createElement('style');
  s.id = 'b-saved-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function placeName(p) {
  if (!p) return '—';
  return p.label || (p.lat != null ? `${Number(p.lat).toFixed(3)}, ${Number(p.lon).toFixed(3)}` : '—');
}

function fmtDate(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function render(el, ctx) {
  ensureStyle();
  const back = () => (history.length > 1 ? history.back() : ctx.go('#plan'));

  const draw = () => {
    const trips = listTrips();
    el.innerHTML = `
    <div class="b-sv">
      <div class="b-top"><button class="b-iconbtn" data-b="back" aria-label="Back">${BACK_SVG}</button></div>
      <h1>Saved trips</h1>
      ${trips.length ? trips.map((t) => {
        const stops = Array.isArray(t.picks) ? t.picks.length : 0;
        const soc = t.startSoc != null ? `start ${Math.round(t.startSoc * 100)}%` : '';
        return `
        <div class="b-item">
          <button class="b-open" data-open="${esc(t.id)}">
            <div class="b-title">${esc(placeName(t.from))} → ${esc(placeName(t.to))}</div>
            <div class="b-meta">${esc(fmtDate(t.savedAt))} · ${stops} charging ${stops === 1 ? 'stop' : 'stops'}${soc ? ' · ' + soc : ''}</div>
          </button>
          <button class="b-del" data-del="${esc(t.id)}">Delete</button>
        </div>`;
      }).join('') : `<div class="b-empty">No saved trips yet. Plan a trip and tap <em>Save</em> on the trip plan.<br><a href="#plan">Plan a trip</a></div>`}
    </div>`;

    el.querySelector('[data-b="back"]').addEventListener('click', back);

    el.querySelectorAll('[data-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const trip = listTrips().find((t) => t.id === btn.dataset.open);
        if (!trip) return draw();
        // Restore into app state; the trip screen re-runs routing from these inputs.
        Object.assign(ctx.state, {
          from: trip.from,
          to: trip.to,
          via: trip.via ?? null,
          routeId: trip.routeId ?? null,
          picks: Array.isArray(trip.picks) ? trip.picks.slice() : [],
          startSoc: trip.startSoc ?? ctx.state.startSoc,
          routes: [],
          candidates: [],
          plan: null,
        });
        ctx.go('#trip');
      });
    });

    el.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteTrip(btn.dataset.del);
        draw();
      });
    });
  };

  draw();
}
