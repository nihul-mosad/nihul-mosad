// מערכת שעות — העלאת אקסל מתוקן: מורידים מ"ייצוא לאקסל", מתקנים, מעלים.
// השינויים נשמרים בטיוטה חדשה בלבד; המערכת הפעילה לא משתנה. נשמרים מזהי השיעורים ותלמידי הקבוצות הפרטניות.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { startServer, launch, newPage, login, serverDoc, settle } from './helpers.mjs';
import { CLASSES } from '../seed.mjs';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const LIB = require.resolve('xlsx/dist/xlsx.full.min.js');

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

async function setup() {
  const page = await newPage(browser);
  await page.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx/, r => r.fulfill({ path: LIB, contentType: 'text/javascript' }));
  await login(page, server.url, 'admin');
  await page.evaluate(([a, b]) => {
    window.prompt = (m, d) => d;
    S.timetable.push({ id: 'Ljoint', day: 5, period: 1, subject: 'חסידות', teacher: 'הרב משותף', classes: [a, b], type: 'class', students: [] });
    S.timetable.push({ id: 'Lpriv', day: 5, period: 2, subject: 'תגבור', teacher: 'מורה פרטני', classes: [a], type: 'private', students: ['s-kept'] });
    goTab('schedule');
  }, [CLASSES[0], CLASSES[1]]);
  await page.waitForSelector('[data-act="tt-fix-pick"]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="tt-export"]')]);
  const buf = Buffer.concat(await (await dl.createReadStream()).toArray());
  return { page, wb: XLSX.read(buf, { type: 'buffer' }) };
}
const upload = (page, wb, name = 'מתוקן.xlsx') => page.setInputFiles('#ttFixFile', { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) });
const rows = (wb, n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' });
const putRows = (wb, n, aoa) => { wb.Sheets[n] = XLSX.utils.aoa_to_sheet(aoa); };

test('העלאת אקסל מתוקן מגיליון "כיתות": תצוגת שינויים, טיוטה חדשה, הפעילה לא משתנה', async () => {
  const { page, wb } = await setup();
  const activeBefore = await page.evaluate(() => JSON.stringify(S.timetable));
  const nBefore = await page.evaluate(() => S.timetable.length);
  // תיקונים בגיליון כיתות: בכיתה הראשונה, יום שישי שיעור 1 — מחליפים מורה בשיעור המשותף? (זה ישבור את המשותף) — לכן מתקנים שיעור רגיל
  const c = rows(wb, 'כיתות');
  const hdr = c.findIndex(r => r[0] === 'שיעור');
  const fri = c[hdr].indexOf('יום שישי');
  // שינוי: תא ראשון לא ריק בבלוק הראשון (לא שישי)
  let changedFrom = null;
  for (let r = hdr + 1; r < c.length && !changedFrom; r++) for (let k = 1; k < c[r].length; k++) {
    if (k !== fri && c[r][k] && !String(c[r][k]).includes('|') && !String(c[r][k]).includes('פרטני')) { changedFrom = c[r][k]; c[r][k] = 'מקצוע חדש – מורה מתקן'; break; }
  }
  assert.ok(changedFrom);
  // תוספת: יום שישי שיעור 3 בכיתה הראשונה (עם מקף רגיל, כמו שמקלידים)
  const r3 = c.findIndex((r, i) => i > hdr && /^שיעור 3/.test(r[0]));
  c[r3][fri] = 'ציור - מורה אמנות';
  putRows(wb, 'כיתות', c);
  await upload(page, wb);
  await page.waitForSelector('[data-act="tt-fix-apply"]');
  const txt = await page.textContent('#main');
  assert.match(txt, /העלאת אקסל מתוקן/);
  assert.match(txt, /שונו \(1\)/); assert.match(txt, /נוספו \(1\)/);
  assert.doesNotMatch(txt, /הוסרו \(/);
  assert.match(txt, /מקצוע חדש – מורה מתקן/); assert.match(txt, /ציור – מורה אמנות/);
  assert.match(txt, /מורים שלא קיימים עדיין במערכת/);
  assert.equal(await page.evaluate(() => JSON.stringify(S.timetable)), activeBefore, 'תצוגה בלבד');
  await page.click('[data-act="tt-fix-apply"]');
  await page.waitForFunction(() => TTV.doc && TTV.cur === TTV.doc.id && !TTV.busy);
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  const vid = await page.evaluate(() => TTV.cur);
  const draft = await serverDoc(page, 'insts/demo/store/ttv_' + vid);
  assert.equal(draft.status, 'draft');
  assert.equal(draft.lessons.length, nBefore + 1);
  assert.ok(draft.lessons.some(l => l.subject === 'מקצוע חדש' && l.teacher === 'מורה מתקן'));
  assert.ok(draft.lessons.some(l => l.subject === 'ציור' && l.teacher === 'מורה אמנות' && l.day === 5 && l.period === 3));
  const j = draft.lessons.find(l => l.subject === 'חסידות');
  assert.equal(j.id, 'Ljoint', 'השיעור המשותף נשמר כשיעור אחד עם אותו מזהה'); assert.equal(j.classes.length, 2);
  const p = draft.lessons.find(l => l.type === 'private' && l.subject === 'תגבור');
  assert.equal(p.id, 'Lpriv'); assert.deepEqual(p.students, ['s-kept'], 'תלמידי הקבוצה הפרטנית נשמרו');
  assert.match(await page.textContent('.ttv-banner'), /טיוטה/);
  // הפעילה לא השתנתה
  assert.equal(await page.evaluate(() => JSON.stringify(S.timetable)), activeBefore);
  assert.deepEqual(page.errors, []);
});

test('העלאת אקסל מתוקן מגיליון "מסכם" + קובץ שאינו מערכת', async () => {
  const { page, wb } = await setup();
  const m = rows(wb, 'מסכם');
  const ci = m[0].indexOf(CLASSES[0]);
  const fr = m.findIndex(r => r[1] && /^שיעור 2/.test(r[1]) && m.slice(0, m.indexOf(r) + 1).reverse().find(x => x[0])[0] === 'יום שישי');
  assert.ok(fr > 0);
  m[fr][ci] = ''; // מחיקת השיעור הפרטני
  putRows(wb, 'מסכם', m);
  await upload(page, wb);
  await page.waitForSelector('[data-act="tt-fix-apply"]');
  const txt = await page.textContent('#main');
  assert.match(txt, /נקרא מגיליון "מסכם"/); assert.match(txt, /הוסרו \(1\)/); assert.match(txt, /תגבור/);
  await page.click('[data-act="tt-fix-cancel"]');
  await page.waitForSelector('[data-act="tt-fix-pick"]');
  // קובץ אחר לגמרי
  const other = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(other, XLSX.utils.aoa_to_sheet([['שם', 'טלפון'], ['א', '1']]), 'גיליון1');
  await upload(page, other, 'אחר.xlsx');
  await page.waitForSelector('[data-act="tt-fix-cancel"]');
  assert.match(await page.textContent('#main'), /לא מצאתי בקובץ את מערכת השעות/);
  assert.deepEqual(page.errors, []);
});
