import { h, icons, pct, short, topbar, placeSearch, getPosition, fetchAll } from './util.js';

const stepper = (label, get, set, min, max) => {
  const val = h('span', { class: 'val' }, pct(get()));
  const bump = (d) => { const v = Math.min(max, Math.max(min, Math.round((get() + d) * 100) / 100)); set(v); val.textContent = pct(v); };
  return h('div', { class: 'row' }, h('span', { class: 'lbl' }, label),
    h('div', { class: 'stepper' },
      h('button', { class: 'icon-btn', 'aria-label': `Lower ${label}`, onclick: () => bump(-0.05), html: icons.minus }), val,
      h('button', { class: 'icon-btn', 'aria-label': `Raise ${label}`, onclick: () => bump(0.05), html: icons.plus })));
};

export async function render(el, ctx) {
  const { state, store, go } = ctx;
  const s = store.getSettings();
  const root = h('div', { class: 'screen pad' });
  el.append(root);
  root.append(topbar(ctx, { right: [
    h('a', { class: 'link-btn', href: '#saved' }, h('span', { html: icons.bookmark }), 'Saved'),
    h('a', { class: 'icon-btn', href: '#settings', 'aria-label': 'Settings', html: icons.gear })] }));
  root.append(h('h1', {}, 'Where to?'));

  // From
  const fromVal = h('div', { class: 'val-line' });
  const fromBox = h('div', { class: 'block' });
  let searchingFrom = false;
  const drawFrom = () => {
    fromBox.replaceChildren();
    if (searchingFrom || !state.from) {
      fromBox.append(placeSearch(ctx, { placeholder: 'Search a starting point', fallback: 'Start', autofocus: searchingFrom,
        onPick: (p) => { state.from = p; searchingFrom = false; drawFrom(); } }));
      if (state.from || searchingFrom) fromBox.append(h('button', { class: 'text-btn', onclick: useGps }, 'Use current location'));
    } else {
      fromBox.append(h('div', { class: 'row' }, h('span', { class: 'val-line' }, state.from.label),
        h('button', { class: 'text-btn accent', onclick: () => { searchingFrom = true; drawFrom(); } }, 'Change')));
    }
  };
  const useGps = async () => {
    state.from = null; searchingFrom = false;
    fromBox.replaceChildren(h('div', { class: 'note' }, 'Locating...'));
    try { state.from = await getPosition(); } catch { state.from = null; searchingFrom = false; }
    drawFrom();
  };
  root.append(h('div', { class: 'field-group' }, h('div', { class: 'cap' }, 'From'), fromBox));
  if (state.from) drawFrom(); else useGps();

  // To
  const toBox = h('div', { class: 'block' });
  const drawTo = () => {
    toBox.replaceChildren();
    if (state.to) toBox.append(h('div', { class: 'row' }, h('span', { class: 'val-line' }, state.to.label),
      h('button', { class: 'text-btn accent', onclick: () => { state.to = null; state.routes = []; drawTo(); } }, 'Change')));
    else toBox.append(placeSearch(ctx, { placeholder: 'Search a destination', onPick: (p) => { state.to = p; state.routes = []; drawTo(); } }));
  };
  drawTo();
  root.append(h('div', { class: 'field-group' }, h('div', { class: 'cap' }, 'To'), toBox));

  // Battery
  const big = h('div', { class: 'big' }, pct(state.startSoc));
  const slider = h('input', { type: 'range', min: 5, max: 100, step: 5, value: Math.round(state.startSoc * 100), 'aria-label': 'Battery now',
    oninput: () => { state.startSoc = Number(slider.value) / 100; big.textContent = pct(state.startSoc); state.picks = null; } });
  root.append(h('div', { class: 'field-group' }, h('div', { class: 'cap' }, 'Battery now'), big, slider));

  root.append(h('div', { class: 'list' },
    stepper('Minimum at chargers', () => store.getSettings().minChargerSoc, (v) => store.setSettings({ minChargerSoc: v }), 0.05, 0.5),
    stepper('Minimum on arrival', () => store.getSettings().minArrivalSoc, (v) => store.setSettings({ minArrivalSoc: v }), 0.05, 0.6)));

  const err = h('div', { class: 'note err', role: 'alert' });
  if (!s.orsKey) err.replaceChildren(h('a', { href: '#settings' }, 'Add your routing key in Settings'));
  const btn = h('button', { class: 'btn primary', onclick: async () => {
    err.textContent = '';
    if (!store.getSettings().orsKey) { err.replaceChildren(h('a', { href: '#settings' }, 'Add your routing key in Settings')); return; }
    if (!state.from || state.from.lat == null) { err.textContent = 'Choose a starting point'; return; }
    if (!state.to) { err.textContent = 'Choose a destination'; return; }
    btn.disabled = true; btn.textContent = 'Finding routes...';
    try {
      state.picks = null; state.plan = null; state.candidates = [];
      await fetchAll(ctx);
      state.routeId = state.routes[0].id;
      go('#routes');
    } catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Plan trip'; }
  } }, 'Plan trip');
  root.append(err, h('div', { class: 'cta' }, btn));
}
