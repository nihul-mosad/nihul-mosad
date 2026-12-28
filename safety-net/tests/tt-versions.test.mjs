// גרסאות מערכת שעות — בסביבת הניסוי המקומית:
// שכפול הפעילה, עריכה עצמאית של הטיוטה, המערכת הפעילה (בשרת ובמודולים אחרים) לא משתנה, הדפסה מהגרסה,
// רענון וכניסה מחדש, תקן וחישובים, ארכיון לקריאה בלבד, הפעלה עם גיבוי אוטומטי וחזרה לגרסה קודמת, מורה לא רואה טיוטות.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login, serverDoc, settle } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

const ttDoc = async page => { const d = await serverDoc(page, 'insts/demo/store/timetable'); return JSON.stringify(d); };
const activeLessons = page => page.evaluate(() => S.timetable.length);
async function openSched(page) {
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; window.__TTV_NOPRINT = 1; window.prompt = (m, d) => d; goTab('schedule'); });
  await page.waitForSelector('.ttv-sel');
}
const pickVersion = (page, label) => page.evaluate(l => { const s = document.querySelector('.ttv-sel'); const o = [...s.options].find(x => x.textContent.indexOf(l) > -1); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); }, label);
const waitOpen = (page, want) => page.waitForFunction(w => w ? (TTV.doc && TTV.cur === TTV.doc.id && !TTV.busy) : (!TTV.cur && !TTV.busy), want);

test('גרסאות: גיבוי אוטומטי, שכפול, עריכה עצמאית, הדפסה, רענון וכניסה מחדש — המערכת הפעילה לא משתנה', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const before = await ttDoc(page), nActive = await activeLessons(page);
  assert.ok(nActive > 0);
  await openSched(page);
  // גיבוי ראשון של המערכת הפעילה נוצר אוטומטית בארכיון
  const idx0 = await serverDoc(page, 'insts/demo/store/ttv_index');
  const bk = Object.entries(idx0.m).find(([, v]) => v.status === 'archive' && v.auto);
  assert.ok(bk, 'לא נוצר גיבוי');
  assert.equal((await serverDoc(page, 'insts/demo/store/ttv_' + bk[0])).lessons.length, nActive);
  // שכפול הפעילה
  await page.click('[data-act="ttv-dup"]');
  await waitOpen(page, true);
  assert.equal(await page.evaluate(() => TTV.doc.lessons.length), nActive);
  assert.match(await page.textContent('.ttv-banner'), /אתה עורך גרסת טיוטה – השינויים אינם משפיעים על מערכת השעות הפעילה/);
  const vid = await page.evaluate(() => TTV.cur);
  // עריכה בטיוטה: מחיקת שיעור והוספת שיעור חדש עם מורה חדש וחיבור כיתות
  await page.evaluate(() => { const l = TTL()[0]; S.ttSlot = { day: l.day, period: l.period }; render(); });
  await page.click('#ttSlotCard [data-act="tt-del"]');
  await page.evaluate(() => { S.ttSlot = { day: 5, period: 3 }; S.ttEdit = { day: 5, period: 3, subject: 'אנגלית', teacher: 'מורה חדש לפיקוח', classes: S.config.classes.slice(0, 2), type: 'class', students: [] }; render(); });
  await page.click('[data-act="tt-save"]');
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  const draft = await serverDoc(page, 'insts/demo/store/ttv_' + vid);
  assert.equal(draft.lessons.length, nActive, 'מחיקה+הוספה');
  assert.ok(draft.lessons.some(l => l.teacher === 'מורה חדש לפיקוח' && l.classes.length === 2));
  // הפעילה לא השתנתה: בשרת, בזיכרון, בצוות ובמודולים אחרים
  assert.equal(await ttDoc(page), before, 'store/timetable השתנה');
  assert.equal(await activeLessons(page), nActive);
  assert.equal(await page.evaluate(() => S.staff.some(x => x.name === 'מורה חדש לפיקוח')), false, 'המורה נוסף לצוות האמיתי');
  assert.equal(await page.evaluate(() => S.timetable.some(l => l.teacher === 'מורה חדש לפיקוח')), false);
  assert.equal(await page.evaluate(() => lessonsOn('2026-12-18').length), 0, 'נוכחות רואה את הטיוטה (יום שישי)');
  // הדפסה מהגרסה
  await page.click('[data-act="ttv-print-menu"]');
  await page.fill('#ttvTitle', 'מערכת שעות לפיקוח – תשפ״ז');
  await page.click('[data-act="ttv-print"][data-k="all"]');
  const pr = await page.evaluate(() => { const r = document.getElementById('ttv-print-root'); return { t: r.textContent, pages: r.querySelectorAll('.ttvp-page').length, printed: window.__printed }; });
  assert.equal(pr.printed, 1);
  assert.ok(pr.t.includes('מערכת שעות לפיקוח – תשפ״ז') && pr.t.includes('מערכת מתוכננת (טיוטה)') && pr.t.includes('מורה חדש לפיקוח'));
  assert.ok(pr.pages >= 5, 'עמודים: ' + pr.pages);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  assert.equal((await serverDoc(page, 'insts/demo/store/ttv_' + vid)).title, 'מערכת שעות לפיקוח – תשפ״ז');
  // חזרה לפעילה
  await pickVersion(page, '(פעילה)'); await waitOpen(page, false);
  assert.equal(await page.$('.ttv-banner'), null);
  assert.equal(await page.evaluate(() => TTL().length), nActive);
  // רענון וכניסה מחדש: הגרסה נשמרה, הפעילה ללא שינוי, ברירת המחדל היא הפעילה
  await page.reload();
  await page.waitForFunction(() => (typeof S !== 'undefined' && S.me) || (document.getElementById('li') && document.getElementById('li').offsetParent), null, { timeout: 15000 });
  if (!(await page.evaluate(() => typeof S !== 'undefined' && !!S.me))) await login(page, server.url, 'admin');
  await openSched(page);
  assert.equal(await page.evaluate(() => TTV.cur), null);
  assert.ok(await page.evaluate(v => !!TTV.index.m[v], vid));
  await pickVersion(page, 'מערכת שעות לפיקוח'); await waitOpen(page, true);
  assert.equal(await page.evaluate(() => TTL().length), nActive);
  assert.equal(await ttDoc(page), before);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('גרסאות: תקן ליבה מקובץ הפיקוח, חישובים, התנגשויות וימי חופשי', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  await openSched(page);
  await page.click('[data-act="ttv-dup"]'); await waitOpen(page, true);
  await page.click('[data-act="ttv-std"]');
  await page.waitForSelector('#ttvStdCard');
  await page.click('#ttvStdCard summary');
  await page.click('[data-act="ttv-std-core"]');
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  const r = await page.evaluate(() => { const R = ttvCalc(); return { req: ttvClsStd('כיתה א׳').req, front: R.front, priv: R.priv, cf: R.cf.length, t: Object.keys(R.T).length }; });
  assert.equal(r.req['עברית'], 6);
  assert.equal(r.req['מתמטיקה'], 5);
  assert.ok(r.front > 0);
  // התנגשות מורה + יום חופשי
  await page.evaluate(() => { const l = TTL()[0]; TTL().push(Object.assign({}, l, { id: 'dup1', classes: [S.config.classes[2]] })); const s = ttvStd(); s.off = { [l.teacher]: [l.day] }; ttSaveL(); render(); });
  const cf = await page.evaluate(() => ttvCalc().cf.map(x => x.k));
  assert.ok(cf.includes('מורה') && cf.includes('יום חופשי'), cf.join(','));
  assert.ok((await page.textContent('#ttvStdCard')).includes('חסר'), 'לא מוצגים חוסרים');
  // התקן נשמר רק בגרסה — לא בפעילה
  const vid = await page.evaluate(() => TTV.cur);
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  assert.equal((await serverDoc(page, 'insts/demo/store/ttv_' + vid)).std.cls['א'].req['עברית'], 6);
  const idx = await serverDoc(page, 'insts/demo/store/ttv_index');
  assert.ok(!(idx.active.std && idx.active.std.cls));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('גרסאות: הפעלה עם גיבוי אוטומטי, חזרה לגרסה קודמת, ארכיון לקריאה בלבד ומחיקה', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const orig = await page.evaluate(() => JSON.stringify(S.timetable.map(l => l.id).sort()));
  await openSched(page);
  await page.click('[data-act="ttv-dup"]'); await waitOpen(page, true);
  await page.evaluate(() => { ttSetL(TTL().slice(0, 5)); ttSaveL(); });
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  // הפעלה
  await page.click('[data-act="ttv-activate"]');
  await page.waitForFunction(() => !TTV.busy && !TTV.cur);
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  assert.equal(await activeLessons(page), 5);
  const srv = (await serverDoc(page, 'insts/demo/store/timetable')).m;
  assert.equal(Object.values(srv).filter(Boolean).length, 5, 'השרת לא עודכן למערכת החדשה');
  const idx = await serverDoc(page, 'insts/demo/store/ttv_index');
  assert.equal(idx.active.name, 'מערכת שעות לפיקוח – תשפ״ז');
  const backups = Object.entries(idx.m).filter(([, v]) => v.auto && v.status === 'archive');
  assert.ok(backups.length >= 2, 'אין גיבוי לפני ההפעלה');
  // חזרה לגרסה הקודמת: פתיחת הגיבוי האחרון (ארכיון) ושחזור
  const last = backups.sort((a, b) => b[1].created - a[1].created)[0][0];
  await page.evaluate(id => ttvOpen(id), last); await waitOpen(page, true);
  assert.match(await page.textContent('.ttv-banner'), /ארכיון/);
  // ארכיון לקריאה בלבד
  const n0 = await page.evaluate(() => TTL().length);
  await page.evaluate(() => ttAction('tt-clear'));
  assert.equal(await page.evaluate(() => TTL().length), n0);
  await page.click('[data-act="ttv-activate"]');
  await page.waitForFunction(() => !TTV.busy && !TTV.cur);
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  assert.equal(await page.evaluate(() => JSON.stringify(S.timetable.map(l => l.id).sort())), orig, 'לא חזרנו בדיוק למערכת המקורית');
  // מחיקת גרסה שאינה פעילה
  const anyV = await page.evaluate(() => ttvList()[0].id);
  await page.evaluate(id => ttvOpen(id), anyV); await waitOpen(page, true);
  await page.click('[data-act="ttv-del"]');
  await page.waitForFunction(() => !TTV.busy && !TTV.cur);
  assert.ok(!(await serverDoc(page, 'insts/demo/store/ttv_' + anyV)), 'הגרסה לא נמחקה');
  assert.equal(await page.evaluate(() => JSON.stringify(S.timetable.map(l => l.id).sort())), orig);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('גרסאות: מורה לא רואה את הבורר ואת הטיוטות', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'teacherA');
  await page.evaluate(() => goTab('schedule'));
  assert.equal(await page.$('.ttv-sel'), null);
  assert.equal(await page.evaluate(() => TTV.loaded), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('גרסאות: כפתור "שינוי שמות המקצועות לפי דרישות הליבה" — רק בטיוטה, רק המקצוע משתנה, תפילה וקודש נוסף נשארים, אפשר לבטל', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const before = await ttDoc(page);
  await openSched(page);
  assert.equal(await page.$('.ttv-bar [data-act="ttv-core-names"]'), null, 'הכפתור מופיע במערכת הפעילה');
  await page.click('[data-act="ttv-dup"]'); await waitOpen(page, true);
  const S0 = ['חומש','גמרא','משנה','הלכה','נביא','פרשת שבוע','שפה','סיפו','חשבון','הנדסה','מדעים','אומנות','ספורט','סדר ניגונים','כישורי חיים','אנגלית','תפילה','חסידות','שיחת הרבי','סיפור חסידי','נרות להאיר',"צבאות ד'",'זהב'];
  await page.evaluate(S0 => { const base = TTL()[0]; ttSetL(S0.map((s, i) => Object.assign({}, base, { id: 'r' + i, subject: s, day: i % 5, period: 1 + (i % 6), teacher: 'מורה ' + i }))); return ttSaveL(); }, S0);
  await page.click('.ttv-bar [data-act="ttv-core-names"]');
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  const got = await page.evaluate(() => Object.fromEntries(TTL().map(l => [l.id, l.subject])));
  const want = { 'חומש': 'תנ"ך ותושב"ע', 'גמרא': 'תנ"ך ותושב"ע', 'משנה': 'תנ"ך ותושב"ע', 'הלכה': 'תנ"ך ותושב"ע', 'נביא': 'תנ"ך ותושב"ע', 'פרשת שבוע': 'תנ"ך ותושב"ע',
    'שפה': 'עברית', 'סיפו': 'עברית', 'חשבון': 'מתמטיקה', 'הנדסה': 'מתמטיקה', 'מדעים': 'טבע ומדעים', 'אומנות': 'אמנות וחינוך גופני', 'ספורט': 'אמנות וחינוך גופני',
    'סדר ניגונים': 'אמנות וחינוך גופני', 'כישורי חיים': 'לימודי החברה', 'אנגלית': 'אנגלית', 'תפילה': 'תפילה', 'חסידות': 'חסידות', 'שיחת הרבי': 'שיחת הרבי',
    'סיפור חסידי': 'סיפור חסידי', 'נרות להאיר': 'נרות להאיר', "צבאות ד'": "צבאות ד'", 'זהב': 'זהב' };
  S0.forEach((s, i) => assert.equal(got['r' + i], want[s], s));
  const one = await page.evaluate(() => TTL().find(l => l.id === 'r8'));
  assert.equal(one.teacher, 'מורה 8'); assert.equal(one.day, 3); assert.equal(one.period, 3);
  const vid = await page.evaluate(() => TTV.cur);
  assert.equal((await serverDoc(page, 'insts/demo/store/ttv_' + vid)).lessons.find(l => l.id === 'r8').subject, 'מתמטיקה');
  assert.equal(await ttDoc(page), before, 'המערכת הפעילה השתנתה');
  // ביטול
  await page.click('#toast .undo');
  await settle(page); await page.waitForFunction(() => SAVE_PENDING === 0);
  assert.equal(await page.evaluate(() => TTL().find(l => l.id === 'r8').subject), 'חשבון');
  // בארכיון — חסום
  await page.evaluate(() => { TTV.doc.status = 'archive'; render(); });
  await page.evaluate(() => ttvAction('ttv-core-names'));
  assert.equal(await page.evaluate(() => TTL().find(l => l.id === 'r8').subject), 'חשבון');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
