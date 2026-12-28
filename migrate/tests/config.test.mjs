import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { switchFiles } from '../switch-config.mjs';
const read = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const files = { 'index.html': read('index.html'), 'clock.html': read('clock.html'), 'sw.js': read('sw.js') };
const cfg = { apiKey: 'k', authDomain: 'new-il.firebaseapp.com', projectId: 'new-il', storageBucket: 'b', messagingSenderId: '1', appId: 'a' };
// מריץ את שורות החיבור האמיתיות מתוך הדפים
const run = (s, v) => new Function(s.match(/const FB_CONFIG=\{[\s\S]*?\};/)[0] + s.match(new RegExp('const ' + v + '=[^;]+;'))[0] + 'return {p:FB_CONFIG.projectId,r:' + v + '};')();
const { regionFor } = createRequire(import.meta.url)('../../functions/region.js');

test('היום: הפרויקט הישן ובלגיה — שום דבר לא השתנה', () => {
  assert.deepEqual(run(files['index.html'], 'AC_FN_REGION'), { p: 'nihul-mosad', r: 'europe-west1' });
  assert.deepEqual(run(files['clock.html'], 'FN_REGION'), { p: 'nihul-mosad', r: 'europe-west1' });
  assert.equal(regionFor('nihul-mosad'), 'europe-west1');
});
test('אחרי ההחלפה: פרויקט חדש ותל אביב, בשני הדפים ובשרת; הגרסה מתקדמת', () => {
  const o = switchFiles(files, cfg), v = +files['index.html'].match(/APP_VER=(\d+)/)[1];
  assert.deepEqual(run(o['index.html'], 'AC_FN_REGION'), { p: 'new-il', r: 'me-west1' });
  assert.deepEqual(run(o['clock.html'], 'FN_REGION'), { p: 'new-il', r: 'me-west1' });
  assert.equal(regionFor('new-il'), 'me-west1');
  assert.ok(o['index.html'].includes('const APP_VER=' + (v + 1) + ';') && o['sw.js'].includes('tt-app-v' + (v + 1)));
  for (const f of ['index.html', 'clock.html']) assert.ok(!/AIza[0-9A-Za-z_-]{30,}|930039998457/.test(o[f]), f + ': לא נשארו פרטי הפרויקט הישן');
});
test('הגדרות חסרות או של הפרויקט הישן נדחות', () => {
  assert.throws(() => switchFiles(files, { ...cfg, appId: '' }));
  assert.throws(() => switchFiles(files, { ...cfg, projectId: 'nihul-mosad' }));
});
