// החלפת מורה במערכת השעות (v94): בשיעור אחד בלחיצה, או בכל השיעורים של מורה, עם ביטול. נשמר לשרת; שאר השדות לא משתנים.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login, serverDoc, INST } from './helpers.mjs';
import { USERS } from '../seed.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });
const A = USERS.teacherA.teacher, M = USERS.teacherMath.teacher;
const tt = async page => (await serverDoc(page, 'insts/' + INST + '/store/timetable')).m;
const ttWait = async (page, ok) => { for (let i = 0; i < 40; i++) { const m = await tt(page); if (ok(m)) return m; await page.waitForTimeout(150); } return tt(page); };

test('החלפת המורה בשיעור אחד מתוך המשבצת', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'admin');
  await page.evaluate(() => { S.tab = 'schedule'; S.ttMode = 'class'; S.ttCls = S.config.classes[0]; S.ttSlot = { day: 0, period: 1 }; render(); });
  await page.selectOption('[data-ttqt="L001"]', M);
  await page.waitForFunction(m => TTL().find(l => l.id === 'L001').teacher === m, M);
  const m = await ttWait(page, m => m.L001.teacher === M);
  assert.equal(m.L001.teacher, M);
  assert.equal(m.L001.subject, 'גמרא'); assert.deepEqual(m.L001.classes, m.L011.classes);
  assert.equal(m.L011.teacher, A, 'שאר השיעורים לא השתנו');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('החלפת מורה בכל השיעורים שלו — אישור, שמירה וביטול', async () => {
  const page = await newPage(browser, { width: 1366, height: 900 });
  await login(page, server.url, 'admin');
  const nA = await page.evaluate(a => TTL().filter(l => l.teacher === a).length, A);
  assert.ok(nA >= 5);
  await page.evaluate(a => { S.tab = 'schedule'; S.ttMode = 'teacher'; S.ttTeacher = a; render(); }, A);
  await page.fill('#tt-sw-to', 'הרב משה חדש');
  await page.click('[data-act="tt-sw-ask"]');
  assert.match(await page.textContent('.tt-sw'), new RegExp('להעביר את כל ' + nA + ' השיעורים'));
  assert.match(await page.textContent('.tt-sw'), /מחנך של/, 'הודעה שהמחנכות לא משתנה');
  await page.click('[data-act="tt-sw-go"]');
  await page.waitForFunction(a => TTL().every(l => l.teacher !== a), A);
  let m = await ttWait(page, m => Object.values(m).every(l => l.teacher !== A));
  assert.equal(Object.values(m).filter(l => l.teacher === 'הרב משה חדש').length, nA);
  assert.equal(Object.values(m).filter(l => l.teacher === A).length, 0);
  assert.equal(await page.evaluate(() => S.ttTeacher), 'הרב משה חדש');
  assert.ok(await page.evaluate(() => S.staff.some(x => x.name === 'הרב משה חדש')), 'המורה החדש נוסף לצוות');
  assert.equal(await page.evaluate(a => S.config.homeroom[S.config.classes[0]], A), A, 'מחנכות הכיתה לא השתנתה');
  // ביטול
  await page.click('#toast .undo');
  await page.waitForFunction(a => TTL().filter(l => l.teacher === a).length > 0, A);
  m = await ttWait(page, m => Object.values(m).filter(l => l.teacher === A).length === nA);
  assert.equal(Object.values(m).filter(l => l.teacher === A).length, nA);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('מורה לא מנהל לא רואה את אפשרויות ההחלפה', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'teacherA');
  await page.evaluate(() => { S.tab = 'schedule'; S.ttSlot = { day: 0, period: 1 }; render(); });
  assert.equal(await page.$('.tt-sw'), null); assert.equal(await page.$('[data-ttqt]'), null);
  await page.context().close();
});
