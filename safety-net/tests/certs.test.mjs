// מצטייני השבוע – הרמזור הירוק (v88): זכאות שבועית לפי מנגנון הרמזור הקיים, בחירה, עריכה, שמירה לארכיון,
// מניעת כפילות, ארכיון עם סינון, היסטוריה בכרטיס התלמיד, פרשת השבוע, והדפסה נקייה. לא נוגעים בנתונים קיימים.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login, serverDump, INST } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

// שבוע שעבר (כולו בעבר): s0 — ירוק עם שבחים ונוכחות; s1 — אירוע שלילי (צהוב); s2 — בלי שום נתון; s3 — רק נוכחות
const seed = () => {
  const c = S.config.classes[0], st = S.students.filter(x => x.cls === c).sort((a, b) => String(a.name).localeCompare(String(b.name), 'he'));
  const ws = addDaysIso(weekStart(), -7), d = k => addDaysIso(ws, k);
  const add = (s, o, day) => S.events.push(Object.assign({ id: 'c' + Math.random().toString(36).slice(2), sid: s.id, sname: s.name, cls: s.cls, date: d(day), time: '10:00', ts: Date.now() }, o));
  S.events = []; S.evArch = []; S.att = {}; S.latt = {}; LIDX = null;
  add(st[0], { type: 'p1', typeName: 'עזר לחבר', kind: 'pos', sev: 1 }, 1);
  add(st[0], { type: 'p1', typeName: 'עזר לחבר', kind: 'pos', sev: 1 }, 2);
  add(st[0], { type: 'p2', typeName: 'השתתפות פעילה', kind: 'pos', sev: 1 }, 3);
  for (const k of [1, 2]) add(st[1], { type: 'e1', typeName: 'הפרעה בשיעור', kind: 'neg', sev: 1 }, k);
  add(st[1], { type: 'e4', typeName: 'שפה לא נקייה', kind: 'neg', sev: 2 }, 3);
  S.att[d(0)] = {}; S.att[d(0)][st[0].id] = 'present'; S.att[d(0)][st[3].id] = 'present';
  S.config.lightPolicy = { on: true };
  S.certs = null; S.ct = null; S.cq = null;
  return { ids: st.map(s => s.id), names: st.map(s => s.name), ws };
};
const certDocs = async page => { const all = (await serverDump(page)).docs; return Object.keys(all).filter(k => k.indexOf('insts/' + INST + '/cert/') === 0).map(k => ({ path: k, d: all[k] })); };

test('פרשת השבוע (לוח ארץ ישראל) ושבוע ללא פרשה', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const r = await page.evaluate(() => [parshaOf('2026-12-13'), parshaOf('2026-12-17'), parshaOf('2026-12-19'), parshaOf('2027-03-07'), parshaOf('2027-04-18'), parshaOf('2027-09-19'), parshaOf('2010-01-01')]);
  assert.deepEqual(r, ['ויגש', 'ויגש', 'ויגש', 'פקודי', '', 'נצבים-וילך', '']);
  await page.context().close();
});

test('זכאות: ירוק כל השבוע, לא בירוק (עם היום והצבע), אין מספיק נתונים — לפי מנגנון הרמזור הקיים', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'teacherA');
  const { ids, ws } = await page.evaluate(seed);
  const r = await page.evaluate(([ids, ws]) => ids.slice(0, 4).map(id => { const E = ctElig(id, ws); return { st: E.st, n: E.days.length, bad: E.bad.length, pr: E.praise }; }), [ids, ws]);
  assert.equal(r[0].st, 'green'); assert.equal(r[0].n, 6);
  assert.deepEqual(r[0].pr, [{ n: 'עזר לחבר', c: 2 }, { n: 'השתתפות פעילה', c: 1 }]);
  assert.equal(r[1].st, 'no'); assert.ok(r[1].bad >= 1);
  assert.equal(r[2].st, 'nodata');
  assert.equal(r[3].st, 'green');
  // הזכאות משתמשת בדיוק ב-autoLight לכל יום
  const same = await page.evaluate(([id, ws]) => { const E = ctElig(id, ws); return E.days.every((d, k) => autoLight(id, ltPolicy(), d).i === E.lv[k]); }, [ids[1], ws]);
  assert.ok(same);
  await page.context().close();
});

test('מחנך: בחירת זכאים, עריכה עם תצוגה חיה, שמירה לארכיון — בלי לגעת בנתונים קיימים', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  const { ids, names, ws } = await page.evaluate(seed);
  const before = await page.evaluate(() => JSON.stringify([S.students, S.events, S.att, S.config.lightPolicy]));
  const dumpBefore = (await serverDump(page)).docs;
  await page.evaluate(() => render());
  assert.ok(await page.$('.nav [data-tab="cert"]'), 'הלשונית מופיעה למחנך');
  await page.click('.nav [data-tab="cert"]');
  // ביום ראשון הלשונית נפתחת כבר על השבוע שעבר (ctDefWeek) — עוברים אחורה רק אם צריך
  if (await page.evaluate(ws => S.ct.week !== ws, ws)) await page.click('[data-act="ct-wk"][data-id="-7"]');
  const t = await page.textContent('#main');
  assert.match(t, /מצטייני השבוע – הרמזור הירוק/);
  assert.match(t, /ירוק כל השבוע/); assert.match(t, /אין מספיק נתונים/); assert.match(t, /לא בירוק: יום/);
  assert.ok(await page.$eval('[data-ctsel="' + ids[1] + '"]', el => el.disabled), 'תלמיד שלא בירוק — לא ניתן לבחירה');
  await page.click('[data-act="ct-all"]');
  const sel = await page.evaluate(() => Object.keys(S.ct.sel).sort());
  assert.deepEqual(sel, [ids[0], ids[3]].sort(), 'סימון כל הזכאים — בלי "אין מספיק נתונים"');
  await page.click('[data-act="ct-start"]');
  await page.waitForSelector('#ct-prev-box canvas');
  assert.match(await page.textContent('#main'), /תעודה 1 מתוך 2/);
  // השבחים מסומנים; ביטול אחד ושינוי הערה
  assert.ok(await page.$('[data-ctp="עזר לחבר"]'));
  await page.uncheck('[data-ctp="השתתפות פעילה"]');
  await page.fill('[data-ctf="note"]', 'כל הכבוד על העזרה לחברים!');
  await page.click('[data-act="ct-ok"]');
  await page.waitForFunction(() => S.cq && S.cq.i === 1);
  let docs = await certDocs(page);
  assert.equal(docs.length, 1);
  const c = docs[0].d;
  assert.ok(docs[0].path.endsWith('/cert/' + ws + '_' + ids[0]));
  assert.equal(c.name, names[0].split(' ').slice(1).join(' ') + ' ' + names[0].split(' ')[0], 'פרטי ואחר כך משפחה'); assert.equal(c.week, ws); assert.equal(c.note, 'כל הכבוד על העזרה לחברים!');
  assert.deepEqual(c.praise, [{ n: 'עזר לחבר', c: 2 }]);
  assert.equal(c.by, 'הרב ישראל ישראלי');
  assert.equal(c.dir, 'הרב מנחם אדלר', 'חתימת המנהל כברירת מחדל');
  assert.match(c.bless, /שורה הראשונה לקבלת פני משיח צדיקינו/);
  assert.deepEqual(await page.evaluate(() => [ctTeacherName('ישראלי ישראל'), ctTeacherName('הרב ישראל ישראלי'), ctFlip('כהן מנחם מענדל')]), ['הרב ישראל ישראלי', 'הרב ישראל ישראלי', 'מנחם מענדל כהן']);
  assert.equal(c.parsha, await page.evaluate(ws => parshaOf(ws), ws));
  assert.ok(c.heb && c.ck && c.at && c.dv === 2);
  // שמירת השאר
  await page.click('[data-act="ct-saveall"]');
  await page.waitForFunction(() => S.cq && Object.keys(S.cq.saved).length === 2);
  docs = await certDocs(page);
  assert.equal(docs.length, 2);
  assert.deepEqual(docs.find(x => x.d.sid === ids[3]).d.praise, [], 'בלי שבחים — לא ממציאים');
  // נתונים קיימים לא השתנו (בזיכרון ובשרת, מלבד מסמכי התעודות ויומן הפעולות)
  assert.equal(await page.evaluate(() => JSON.stringify([S.students, S.events, S.att, S.config.lightPolicy])), before);
  const after = (await serverDump(page)).docs;
  Object.keys(dumpBefore).forEach(k => { if (!/\/(log|actlog|act)\b/.test(k)) assert.deepEqual(after[k], dumpBefore[k], 'לא השתנה: ' + k); });
  Object.keys(after).filter(k => !(k in dumpBefore)).forEach(k => assert.match(k, /\/cert\/|\/log|act/, 'מסמך חדש מותר רק לתעודות/יומן: ' + k));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('כפילות: תעודה קיימת לאותו שבוע — הודעה, שימוש בקיימת או עדכון (אותו מסמך)', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  const { ids, ws } = await page.evaluate(seed);
  await page.evaluate(async ([id, ws]) => { await ctLoad(); ctState().week = ws; ctQueue([id], ws); await ctSaveOne(id); S.cq = null; S.ct.mode = 'pick'; S.tab = 'cert'; render(); }, [ids[0], ws]);
  assert.match(await page.textContent('#main'), /כבר נוצרה תעודה/);
  await page.check('[data-ctsel="' + ids[0] + '"]');
  await page.click('[data-act="ct-start"]');
  assert.match(await page.textContent('.ct-dup'), /כבר קיימת תעודה לתלמיד זה לשבוע זה/);
  await page.click('[data-act="ct-upd"]');
  await page.fill('[data-ctf="note"]', 'עדכון');
  await page.click('[data-act="ct-ok"]');
  await page.waitForFunction(() => S.cq && S.cq.saved[Object.keys(S.cq.saved)[0]]);
  const docs = await certDocs(page);
  assert.equal(docs.length, 1, 'אין כפילות');
  assert.equal(docs[0].d.note, 'עדכון');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('ארכיון: סינון, פתיחה מחדש; כרטיס התלמיד מציג היסטוריה ומספר תעודות השנה', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'admin');
  const { ids, names, ws } = await page.evaluate(seed);
  await page.evaluate(async ([ids, ws]) => { await ctLoad(); ctState(); ctQueue([ids[0], ids[3]], ws); for (const id of [ids[0], ids[3]]) await ctSaveOne(id); S.cq = null; S.ct.mode = 'arch'; S.tab = 'cert'; render(); }, [ids, ws]);
  assert.equal(await page.$$eval('.ct-tab tbody tr', r => r.length), 2);
  await page.fill('#ctq-s', names[3]);
  assert.equal(await page.$$eval('.ct-tab tbody tr', r => r.length), 1);
  await page.click('.ct-tab [data-act="ct-open"]');
  await page.waitForSelector('#ct-prev-box canvas');
  assert.match(await page.textContent('#main'), /נשמרה בארכיון/);
  await page.evaluate(id => { S.cardId = id; S.tab = 'card'; render(); }, ids[0]);
  await page.waitForSelector('.ct-hist .ct-yr');
  assert.equal((await page.textContent('.ct-hist .ct-yr')).trim(), '1');
  assert.ok(await page.$('.ct-hist [data-act="ct-rprint"]'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('הדפסה נקייה: רק התעודות, עמוד לכל תעודה, בלי תפריטים וכפתורים; PDF תקין', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'admin');
  const { ids, ws } = await page.evaluate(seed);
  await page.evaluate(() => { window.print = () => { window.__printed = Array.from(document.querySelectorAll('#ct-print-root img')).length; }; });
  const recs = await page.evaluate(async ([ids, ws]) => { await ctLoad(); ctState(); ctQueue([ids[0], ids[3]], ws); for (const id of [ids[0], ids[3]]) await ctSaveOne(id); return ctSavedRecs().length; }, [ids, ws]);
  assert.equal(recs, 2);
  await page.evaluate(() => ctPrint(ctSavedRecs()));
  await page.waitForFunction(() => window.__printed === 2);
  await page.emulateMedia({ media: 'print' });
  const vis = await page.evaluate(() => ({ side: document.querySelector('.side').getClientRects().length, main: document.getElementById('main').getClientRects().length, btns: Array.from(document.querySelectorAll('button')).filter(b => b.getClientRects().length).length, root: getComputedStyle(document.getElementById('ct-print-root')).display, imgs: Array.from(document.querySelectorAll('#ct-print-root img')).filter(i => i.getClientRects().length).length }));
  assert.equal(vis.side, 0, 'התפריט מוסתר'); assert.equal(vis.main, 0, 'המסך מוסתר'); assert.equal(vis.btns, 0, 'אין כפתורים גלויים'); assert.equal(vis.root, 'block'); assert.equal(vis.imgs, 2);
  await page.emulateMedia({ media: 'screen' });
  const pdf = await page.evaluate(async () => { const jp = []; for (const r of ctSavedRecs()) jp.push(ctJpg(await ctCanvas(r, 1))); const b = sumPdfBytes(jp, 1240, 1754); const t = await b.text(); return { start: t.slice(0, 8), pages: (t.match(/\/Type \/Page /g) || []).length }; });
  assert.equal(pdf.start, '%PDF-1.4'); assert.equal(pdf.pages, 2);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('הרשאות: מורה שאינו מחנך לא רואה את הלשונית; לשונית מוסתרת כשהרמזור כבוי (למחנך)', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'teacherMath');
  await page.evaluate(() => { S.config.lightPolicy = { on: true }; render(); });
  assert.equal(await page.$('.nav [data-tab="cert"]'), null);
  await page.context().close();
  const p2 = await newPage(browser);
  await login(p2, server.url, 'teacherA');
  await p2.evaluate(() => { S.config.lightPolicy = { on: false }; render(); });
  assert.equal(await p2.$('.nav [data-tab="cert"]'), null);
  await p2.context().close();
});

test('חזר לירוק באמצע השבוע: מסומן "חזר לירוק השבוע", אפשר לבחור ידנית, לא נכלל ב"סימון כל הזכאים"', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'teacherA');
  const { ids, ws } = await page.evaluate(seed);
  // s1 היה צהוב בתחילת השבוע; מקזזים בסוף השבוע עם השתתפות פעילה
  const st = await page.evaluate(([id, ws]) => {
    const s = studentById(id), d = k => addDaysIso(ws, k);
    S.events = S.events.filter(e => e.sid !== id);
    for (const k of [0, 0, 0, 1]) S.events.push({ id: 'n' + Math.random(), sid: id, sname: s.name, cls: s.cls, date: d(k), time: '09:00', type: 'e1', typeName: 'הפרעה בשיעור', kind: 'neg', sev: 1 });
    for (const k of [3, 3, 4, 4]) S.events.push({ id: 'q' + Math.random(), sid: id, sname: s.name, cls: s.cls, date: d(k), time: '11:00', type: 'p3', typeName: 'השתתפות פעילה', kind: 'pos', sev: 1 });
    const E = ctElig(id, ws); return [E.st, Math.max(...E.lv), E.lv[E.lv.length - 1]];
  }, [ids[1], ws]);
  assert.equal(st[0], 'late'); assert.ok(st[1] > 0); assert.equal(st[2], 0);
  await page.evaluate(ws => { S.tab = 'cert'; S.ct = { mode: 'pick', cls: S.config.classes[0], week: ws, sel: {}, q: {} }; render(); }, ws);
  assert.match(await page.textContent('#main'), /חזר לירוק ביום/);
  assert.equal(await page.$eval('[data-ctsel="' + ids[1] + '"]', el => el.disabled), false);
  await page.click('[data-act="ct-all"]');
  assert.equal(await page.evaluate(id => !!S.ct.sel[id], ids[1]), false);
  await page.check('[data-ctsel="' + ids[1] + '"]');
  assert.equal(await page.evaluate(id => !!S.ct.sel[id], ids[1]), true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
