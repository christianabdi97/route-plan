import { getSettings, setSettings, clearAll } from '../store.js';
import { kwhPerKm } from '../car.js';

const ORS_URL =
  'https://api.heigit.org/pelias/v1/autocomplete?text=Semarang&boundary.country=ID&size=1';

const CSS = `
.b-set{padding:0 24px 40px;max-width:480px;margin:0 auto;color:var(--ink)}
.b-top{display:flex;align-items:center;gap:8px;height:56px;padding-top:env(safe-area-inset-top)}
.b-iconbtn{width:44px;height:44px;display:grid;place-items:center;background:none;border:0;color:var(--ink);cursor:pointer;border-radius:12px}
.b-set h1{font-size:28px;font-weight:600;letter-spacing:-.02em;margin:8px 0 16px}
.b-sec{font-size:13px;color:var(--sub);font-weight:500;margin:28px 0 4px;text-transform:uppercase;letter-spacing:.06em}
.b-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:10px 0;border-bottom:1px solid var(--line)}
.b-row>label,.b-row>span.b-lbl{font-size:16px;flex:1}
.b-sub{font-size:13px;color:var(--sub);margin-top:2px}
.b-in{font:inherit;font-size:16px;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:0 12px;height:44px;min-width:0;box-sizing:border-box}
.b-in[type=number]{width:96px;text-align:right}
.b-key{flex:1;display:flex;gap:6px;align-items:center}
.b-key .b-in{flex:1;width:100%}
.b-btn{font:inherit;font-size:16px;font-weight:500;height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--ink);cursor:pointer}
.b-btn.b-pri{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.b-btn.b-danger{color:#C0392B}
.b-seg{display:flex;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.b-seg button{font:inherit;font-size:14px;height:40px;padding:0 14px;background:var(--bg);color:var(--sub);border:0;cursor:pointer}
.b-seg button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.b-range{width:100%;accent-color:var(--accent);margin:6px 0 0}
.b-status{font-size:14px;margin-top:8px;min-height:20px}
.b-ok{color:var(--accent)}
.b-err{color:#C0392B}
.b-about{font-size:13px;color:var(--sub);line-height:1.5;margin-top:24px}
.b-about a{color:var(--accent)}
@media (prefers-reduced-motion:reduce){.b-set *{transition:none!important}}
`;

function ensureStyle() {
  if (document.getElementById('b-settings-style')) return;
  const s = document.createElement('style');
  s.id = 'b-settings-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

const BACK_SVG =
  '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const EYE_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
}

// Turns any error into a short message without echoing the key.
function safeMessage(err, key) {
  let msg = (err && err.message) || String(err);
  if (key) msg = msg.split(key).join('[key]');
  return msg.slice(0, 200);
}

export function render(el, ctx) {
  ensureStyle();
  const s = getSettings();
  const save = (patch) => setSettings(patch);
  const back = () => (history.length > 1 ? history.back() : ctx.go('#plan'));

  el.innerHTML = `
  <div class="b-set">
    <div class="b-top">
      <button class="b-iconbtn" data-b="back" aria-label="Back">${BACK_SVG}</button>
    </div>
    <h1>Settings</h1>

    <div class="b-sec">Routing</div>
    <div class="b-row" style="flex-direction:column;align-items:stretch">
      <label for="b-ors">OpenRouteService key</label>
      <div class="b-key" style="margin-top:6px">
        <input id="b-ors" class="b-in" type="password" autocomplete="off" spellcheck="false"
          value="${esc(s.orsKey)}" placeholder="Paste your key">
        <button class="b-iconbtn" data-b="eye" aria-label="Show key" aria-pressed="false">${EYE_SVG}</button>
        <button class="b-btn" data-b="test">Test</button>
      </div>
      <div class="b-status" data-b="status" role="status"></div>
    </div>

    <div class="b-sec">Car</div>
    <div class="b-row">
      <label for="b-kwh">Usable battery (kWh)</label>
      <input id="b-kwh" class="b-in" type="number" inputmode="decimal" min="10" max="120" step="0.5" value="${esc(s.usableKwh)}">
    </div>
    <div class="b-row" style="flex-direction:column;align-items:stretch">
      <div style="display:flex;justify-content:space-between">
        <label for="b-cons">Consumption factor</label>
        <span class="b-sub" data-b="cons-out"></span>
      </div>
      <input id="b-cons" class="b-range" type="range" min="0.8" max="1.3" step="0.05" value="${esc(s.consumptionFactor)}">
    </div>

    <div class="b-sec">Charging limits</div>
    <div class="b-row">
      <label for="b-minc">Minimum at chargers</label>
      <span class="b-sub"><input id="b-minc" class="b-in" type="number" min="5" max="50" step="5" value="${Math.round(s.minChargerSoc * 100)}" style="width:76px;text-align:right"> %</span>
    </div>
    <div class="b-row">
      <label for="b-mina">Minimum on arrival</label>
      <span class="b-sub"><input id="b-mina" class="b-in" type="number" min="5" max="50" step="5" value="${Math.round(s.minArrivalSoc * 100)}" style="width:76px;text-align:right"> %</span>
    </div>

    <div class="b-sec">Appearance</div>
    <div class="b-row">
      <span class="b-lbl">Theme</span>
      <div class="b-seg" role="group" aria-label="Theme">
        <button data-theme-opt="auto" aria-pressed="${s.theme === 'auto'}">Auto</button>
        <button data-theme-opt="light" aria-pressed="${s.theme === 'light'}">Light</button>
        <button data-theme-opt="dark" aria-pressed="${s.theme === 'dark'}">Dark</button>
      </div>
    </div>

    <div class="b-sec">Data</div>
    <div class="b-row">
      <button class="b-btn b-danger" data-b="clear">Clear saved data</button>
    </div>
    <p class="b-about">Charger data: Open Charge Map, CC BY 4.0. Details in
      <a href="data/ATTRIBUTION.md" target="_blank" rel="noopener">data/ATTRIBUTION.md</a>.
      For personal use; verify chargers before relying on them.</p>
  </div>`;

  const q = (sel) => el.querySelector(sel);
  const status = q('[data-b="status"]');

  const updateCons = () => {
    const f = Number(q('#b-cons').value);
    const kwh100 = kwhPerKm({ consumptionFactor: f }, 100) * 100;
    q('[data-b="cons-out"]').textContent = `Highway use ≈ ${kwh100.toFixed(1)} kWh/100 km`;
  };
  updateCons();

  q('[data-b="back"]').addEventListener('click', back);

  const keyInput = q('#b-ors');
  keyInput.addEventListener('change', () => save({ orsKey: keyInput.value.trim() }));

  q('[data-b="eye"]').addEventListener('click', (e) => {
    const shown = keyInput.type === 'text';
    keyInput.type = shown ? 'password' : 'text';
    e.currentTarget.setAttribute('aria-pressed', String(!shown));
    e.currentTarget.setAttribute('aria-label', shown ? 'Show key' : 'Hide key');
  });

  q('[data-b="test"]').addEventListener('click', async () => {
    const key = keyInput.value.trim();
    if (!key) {
      status.className = 'b-status b-err';
      status.textContent = 'Enter a key first.';
      return;
    }
    save({ orsKey: key });
    status.className = 'b-status';
    status.textContent = 'Testing…';
    try {
      const res = await fetch(ORS_URL, { headers: { Authorization: key } });
      if (res.ok) {
        status.className = 'b-status b-ok';
        status.textContent = 'OK. The key works.';
      } else {
        let detail = '';
        try {
          const body = await res.json();
          detail = body?.error?.message ?? body?.message ?? '';
        } catch {
          /* no JSON body */
        }
        status.className = 'b-status b-err';
        status.textContent = `Error ${res.status}${detail ? ': ' + safeMessage(detail, key) : ''}`;
      }
    } catch (err) {
      status.className = 'b-status b-err';
      status.textContent = `Network error: ${safeMessage(err, key)}`;
    }
  });

  q('#b-kwh').addEventListener('change', (e) => {
    const v = Number(e.target.value);
    if (v >= 10 && v <= 120) save({ usableKwh: v });
    else e.target.value = getSettings().usableKwh;
  });

  q('#b-cons').addEventListener('input', updateCons);
  q('#b-cons').addEventListener('change', (e) => save({ consumptionFactor: Number(e.target.value) }));

  q('#b-minc').addEventListener('change', (e) => {
    const v = Math.min(50, Math.max(5, Number(e.target.value) || 15));
    e.target.value = v;
    save({ minChargerSoc: v / 100 });
  });
  q('#b-mina').addEventListener('change', (e) => {
    const v = Math.min(50, Math.max(5, Number(e.target.value) || 20));
    e.target.value = v;
    save({ minArrivalSoc: v / 100 });
  });

  el.querySelectorAll('[data-theme-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.themeOpt;
      save({ theme });
      applyTheme(theme);
      el.querySelectorAll('[data-theme-opt]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b === btn)),
      );
    });
  });

  q('[data-b="clear"]').addEventListener('click', () => {
    if (!window.confirm('Delete saved trips, notes, favourites, reports and your key from this device?')) return;
    clearAll();
    applyTheme('auto');
    render(el, ctx); // same hash, so re-render in place with defaults
  });
}
