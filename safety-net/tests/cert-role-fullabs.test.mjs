// v93: כותרת החותם בתעודת הירוקים — "המחנך", ובכיתה ב' "המחנכת";
// ובכרטיס התלמיד — נתון "ימי חיסור מלאים" (ימים שלא נכח באף שיעור) בנוסף לרישומי השיעור.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

test('כותרת החותם בתעודה: המחנך, ובכיתה ב׳ המחנכת', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const r = await page.evaluate(() => ["כיתה א׳", "כיתה ב׳", "כיתה ב'", 'ב', 'ב1', 'כיתה ג׳', 'כיתה ה׳', '', undefined].map(ctByRole));
  assert.deepEqual(r, ['המחנך', 'המחנכת', 'המחנכת', 'המחנכת', 'המחנכת', 'המחנך', 'המחנך', 'המחנך', 'המחנך']);
  assert.ok(await page.evaluate(() => CT_TITLE.test('המורה דינה') && CT_TITLE.test('המחנכת שרה')), 'שם עם תואר לא מקבל "הרב"');
  await page.context().close();
});

test('ימי חיסור מלאים: רק ימים שלא נכח באף שיעור, כולל חיסור יומי ובאישור', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const r = await page.evaluate(() => {
    const s = S.students[0], id = s.id;
    S.att = {}; S.latt = {}; LIDX = null;
    const L = (d, l, v) => { (S.latt[d] = S.latt[d] || {})[l + ':' + id] = v; };
    L('2026-11-01', 'a', 'absent'); L('2026-11-01', 'b', 'absent');       // יום מלא
    L('2026-11-02', 'a', 'absent'); L('2026-11-02', 'b', 'present');      // חלקי — לא נספר
    L('2026-11-03', 'a', 'excused'); L('2026-11-03', 'b', 'excused');     // מלא באישור
    S.att['2026-11-04'] = { [id]: 'absent' };                              // חיסור יומי בלי שיעורים
    S.att['2026-11-05'] = { [id]: 'present' };
    LIDX = null;
    const f = fullAbsDays(id, '2000-01-01', '2100-01-01');
    S.cardId = id; S.tab = 'card'; render();
    return { f, txt: document.querySelector('.s3-fad') && document.querySelector('.s3-fad').textContent, cls: document.body.textContent.includes('ימי חיסור מלאים') };
  });
  assert.deepEqual(r.f, { days: 3, abs: 2, exc: 1 });
  assert.ok(r.cls);
  assert.match(r.txt || '', /ימי חיסור מלאים: 3/);
  assert.match(r.txt || '', /מהם 1 באישור/);
  assert.equal(page.errors.length, 0, page.errors.join('\n'));
  await page.context().close();
});
