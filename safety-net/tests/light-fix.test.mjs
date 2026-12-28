// רמזור v95: נוכחות יומית נספרת במעקב, משך מעקב לפי החלטת המחנך, קיזוז שבחים שאינם בקבוצה, באנר ממתינים לטיפול / חזרו לירוק.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login, serverDump, INST } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

const setup = () => {
  const c = S.config.classes[0], st = S.students.filter(x => x.cls === c).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
  S.events = []; S.evArch = []; S.att = {}; S.latt = {}; LIDX = null; LT_BN = null;
  S.config.lightPolicy = { on: true, climate: { start: daysAgo(30) } };
  try { localStorage.removeItem('tt-lt-bn'); } catch (e) {}
  window.__add = (s, type, ago, o) => { const t = evType(type); const e = Object.assign({ id: 'x' + Math.random().toString(36).slice(2), sid: s.id, sname: s.name, cls: s.cls, date: daysAgo(ago), time: '10:00', ts: Date.now() - ago * 864e5, type, typeName: t.name, kind: t.kind, sev: t.sev }, o || {}); S.events.push(e); return e; };
  window.__present = (s, ago) => { const d = daysAgo(ago); S.att[d] = S.att[d] || {}; S.att[d][s.id] = 'present'; };
  return st.map(s => s.id);
};

test('מעקב שפה לא נקייה: נוכחות יומית נספרת; משך מעקב אישי; סיום מיידי', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const s = S.students.filter(x => x.cls === S.config.classes[0])[0], P = ltPolicy();
    const ev = __add(s, 'e4', 8);
    const a = autoLight(s.id, P).i;                    // אין נוכחות — במעקב (צהוב)
    for (const k of [7, 6, 5]) __present(s, k);
    const b = autoLight(s.id, P).i;                    // 3 ימים מתוך 5 — עדיין במעקב
    for (const k of [4, 3]) __present(s, k);
    const c = autoLight(s.id, P).i;                    // 5 ימי נוכחות יומית — חזר לירוק
    S.att = {}; ev.fuDays = 2; __present(s, 7); __present(s, 6);
    const d = autoLight(s.id, P);                      // משך אישי 2 ימים
    S.att = {}; ev.fuDays = 0;
    const e = autoLight(s.id, P).i;                    // סיום המעקב עכשיו
    return { a, b, c, d: d.i, req: d.follow[0].required, e };
  });
  assert.deepEqual(r, { a: 1, b: 1, c: 0, d: 0, req: 2, e: 0 });
  await page.context().close();
});

test('קיזוז אחרי ההשקה: שבח שאינו בקבוצה מקזז אירועים שאינם בקבוצה; קבוצת "שיעור" נשמרת', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const st = S.students.filter(x => x.cls === S.config.classes[0]), P = ltPolicy();
    for (const k of [5, 4, 3, 2]) __add(st[0], 'e2', k);        // 4 נק׳ יציאה ללא רשות
    const a = autoLight(st[0].id, P);
    __add(st[0], 'p1', 1); __add(st[0], 'p2', 1);               // 2 שבחים = נקודה
    const b = autoLight(st[0].id, P);
    for (const k of [5, 4, 3, 2]) __add(st[1], 'e1', k);        // הפרעה בשיעור — קבוצת "שיעור"
    __add(st[1], 'p1', 1); __add(st[1], 'p2', 1);               // צל״ש לא מקזז קבוצה אחרת
    const c = autoLight(st[1].id, P);
    __add(st[1], 'p3', 1); __add(st[1], 'p3', 0);               // השתתפות פעילה — מקזזת
    const d = autoLight(st[1].id, P);
    return [a.i, b.i, b.offset, c.i, d.i];
  });
  assert.deepEqual(r, [1, 0, 1, 1, 0]);
  await page.context().close();
});

test('באנר: ממתינים לטיפול וחזרו לירוק; "טופל" מהבאנר; הסתרה; מחנך רואה רק את הכיתה שלו', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  const ids = await page.evaluate(setup);
  await page.evaluate(() => {
    const st = S.students.filter(x => x.cls === S.config.classes[0]);
    __add(st[0], 'e6', 2); __add(st[0], 'e6', 4);                                        // אלימות — ממתין לטיפול
    __add(st[1], 'e4', 9); for (const k of [8, 7, 6, 5, 4]) __present(st[1], k); // שפה: סיים מעקב לפני 3 ימים
    const other = { id: 'zz-other', name: 'תלמיד אחר', cls: S.config.classes[1] };
    __add(other, 'e6', 1);                                         // כיתה אחרת — לא אצל המחנך
    S.tab = 'dash'; render();
  });
  await page.waitForSelector('.lt-bn');
  const t = await page.textContent('.lt-bn');
  assert.match(t, /2 תלמידים ממתינים לטיפול/, 'שורה לכל תלמיד, מהכיתה שלו בלבד');
  assert.equal(await page.locator('.lt-bn-k').count(), 2, 'שני אירועים של אותו תלמיד = שורה אחת');
  const kid = '.lt-bn-k[data-kid="' + ids[0] + '"] ';
  assert.match(await page.textContent(kid + '.lt-bn-why'), /למה עדיין כתום.*2 אירועי אלימות עדיין לא סומנו/);
  assert.match(t, /חזרו לירוק בשבוע האחרון/);
  const back = await page.evaluate(() => ltBannerData().back.map(x => x.s.id));
  assert.deepEqual(back, [ids[1]]);
  // פותחים את האירועים ובוחרים רק אחד
  await page.click(kid + '[data-act="lt-bn-k"]');
  assert.equal(await page.locator(kid + 'input[type="checkbox"]').count(), 2);
  assert.ok(await page.isDisabled(kid + '[data-act="lt-bn-done"]'));
  await page.locator(kid + 'input[type="checkbox"]').first().check();
  await page.fill('#lt-bn-note', 'שיחה עם ההורים');
  await page.evaluate(() => render());                              // רענון באמצע לא מוחק את הבחירה
  assert.ok(await page.locator(kid + 'input[type="checkbox"]').first().isChecked());
  assert.equal(await page.inputValue('#lt-bn-note'), 'שיחה עם ההורים');
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.click(kid + '[data-act="lt-bn-done"]');
  await page.waitForFunction(k => /אירוע אלימות אחד עדיין לא סומן/.test(document.querySelector(k).textContent), kid + '.lt-bn-why');
  const saved = await page.evaluate(id => S.events.filter(e => e.sid === id).map(e => [!!e.handled, e.hnote || '']), ids[0]);
  assert.deepEqual(saved.sort(), [[false, ''], [true, 'שיחה עם ההורים']]);
  // השני — התלמיד יורד מהבאנר; ביטול מחזיר אותו
  await page.locator(kid + 'input[type="checkbox"]').check();
  await page.click(kid + '[data-act="lt-bn-done"]');
  await page.waitForFunction(k => !document.querySelector(k), kid + '.lt-bn-why');
  await page.locator('#toast button').click();
  await page.waitForSelector(kid + '.lt-bn-why');
  // שמירה שנכשלה לא מסמנת טופל
  const bad = await page.evaluate(async id => { const o = save; save = async () => false; S.ltBnSel = S.events.filter(e => e.sid === id && !e.handled).map(e => e.id); await ltBannerDone(id); save = o; return S.events.filter(e => e.sid === id && !e.handled).length; }, ids[0]);
  assert.equal(bad, 1);
  await page.click('[data-act="lt-bn-x"]');
  assert.equal(await page.$('.lt-bn'), null, 'הוסתר');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('כרטיס התלמיד: המחנך קובע משך מעקב (כולל סיום עכשיו) ונשמר בשרת', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  await page.evaluate(setup);
  const id = await page.evaluate(async () => { const s = S.students.filter(x => x.cls === S.config.classes[0])[0]; const e = __add(s, 'e4', 3); await save(K.events, S.events); S.cardId = s.id; S.tab = 'card'; render(); return [s.id, e.id]; });
  await page.waitForSelector('[data-lt-fu] select');
  assert.match(await page.textContent('.lt-climate'), /0 מתוך 5 ימי נוכחות/);
  await page.selectOption('[data-lt-fu] select', '0');
  await page.click('[data-lt-fu] button[type="submit"]');
  await page.waitForFunction(id => autoLight(id).i === 0, id[0]);
  let found = null;
  for (let i = 0; i < 30 && !found; i++) { const d = (await serverDump(page)).docs; found = JSON.stringify(d).indexOf('"fuDays":0') > -1; if (!found) await page.waitForTimeout(150); }
  assert.ok(found, 'משך המעקב נשמר בשרת');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('סיום המעקב עכשיו מסיים גם מעקב אלימות שלא סומן טופל; הנקודות עדיין קובעות; אפשר לבטל', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  await page.evaluate(setup);
  const id = await page.evaluate(async () => { const s = S.students.filter(x => x.cls === S.config.classes[0])[0]; __add(s, 'e6', 2); await save(K.events, S.events); S.cardId = s.id; S.tab = 'card'; render(); return s.id; });
  assert.equal(await page.evaluate(id => autoLight(id).i, id), 2, 'כתום');
  await page.selectOption('[data-lt-fu] select', '0');
  await page.click('[data-lt-fu] button[type="submit"]');
  await page.waitForFunction(id => autoLight(id).i === 0, id);
  assert.match(await page.textContent('.lt-climate'), /הסתיים בהחלטת המחנך/);
  await page.click('.lt-climate [data-act="lt-fu-def"]');
  await page.waitForFunction(id => autoLight(id).i === 2, id);
  // נקודות: מעקב שהסתיים לא מוחק נקודות רגילות
  const r = await page.evaluate(id => { const s = studentById(id); for (const k of [3, 2, 1]) __add(s, 'e5', k); const e = S.events.find(x => x.type === 'e6'); e.fuDays = 0; const L = autoLight(id); return [L.i, L.score]; }, id);
  assert.ok(r[0] >= 1 && r[1] >= 4, 'הצבע נקבע לפי הנקודות');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
