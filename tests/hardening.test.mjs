import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { esc } from '../js/esc.js';

test('esc escapes all five HTML characters', () => {
  assert.equal(esc(`<a href="x" onclick='y'>&</a>`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(5), '5');
});

test('no UI module keeps its own esc copy', () => {
  for (const f of ['settings', 'charger', 'saved', 'stops']) {
    const src = readFileSync(new URL(`../js/ui/${f}.js`, import.meta.url), 'utf8');
    assert.ok(!/function esc\(|const esc =/.test(src), f);
    assert.ok(src.includes("from '../esc.js'"), f);
  }
});

const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('service worker precaches only files that exist', () => {
  const list = sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1];
  const files = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  assert.ok(files.includes('js/esc.js'));
  for (const f of files) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
});

test('every CDN host in index.html is runtime-cached; tile hosts are not', () => {
  const hosts = new Set([...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="https:\/\/([^/"]+)/g)].map((m) => m[1]));
  hosts.delete('fonts.gstatic.com'); // preconnect only
  const cdn = sw.match(/const CDN_HOSTS = \[([^\]]*)\]/)[1];
  for (const h of hosts) assert.ok(cdn.includes(`'${h}'`), h);
  assert.ok(!/openfreemap|tile/i.test(cdn));
});

test('service worker has a network timeout and a bumped cache', () => {
  assert.match(sw, /NETWORK_TIMEOUT_MS = 4000/);
  assert.match(sw, /const CACHE = 'rp-v7'/);
});

test('live announcements use a dedicated status region, not <main>', () => {
  assert.match(html, /<main id="view"><\/main>/);
  assert.match(html, /id="status"[^>]*role="status"/);
});

test('personal trip scripts are not shipped', () => {
  assert.ok(!existsSync(new URL('../scripts/try_personal.mjs', import.meta.url)));
});
