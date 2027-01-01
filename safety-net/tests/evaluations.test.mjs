// v98: הערכה מאירה. תלמידים פיקטיביים בלבד. חמש כיתות א–ה.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSeed, keyify } from '../seed.mjs';
import { startServer, launch, newPage, login, settle, serverDoc, serverDump, INST } from './helpers.mjs';

const B = 'insts/' + INST + '/', CL = ['א', 'ב', 'ג', 'ד', 'ה'].map(x => 'כיתה ' + x + '׳'), SHOTS = process.env.SHOTS;
let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

function seed5(extra) {
  const s = buildSeed(), cfg = s.docs[B + 'store/config'].v; cfg.classes = CL; cfg.feats = { eval: 'all' };
  CL.slice(1).forEach((c, i) => { cfg.homeroom[c] = 'הרב מחנך ' + 'בגדה'[i]; });
  CL.slice(3).forEach((c, i) => { const m = {}, r = {}; for (let n = 1; n <= 4; n++) { const id = 'x' + i + n; m[id] = { id, name: 'תלמיד בדיקה ' + 'אבגד'[n - 1], cls: c }; r[id] = m[id]; }
    s.docs[B + 'cls/' + keyify(c)] = { m, o: Object.keys(m) }; s.docs[B + 'roster/' + keyify(c)] = { m: r }; });
  if (extra) extra(s); return s;
}
async function open(who, data, size) {
  const page = await newPage(browser, Object.assign({ seed: false }, size));
  await page.addInitScript(d => { if (!sessionStorage.getItem('__fakefs__')) sessionStorage.setItem('__fakefs__', JSON.stringify(Object.assign({ seq: 1000, writes: 0 }, d))); }, data);
  await login(page, server.url, who); await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  return page;
}
const ready = p => p.waitForFunction(() => S.em && S.em.cfg && !S.em.busy);
const go = async p => { await p.evaluate(() => goTab('eval')); await ready(p); await settle(p); };
const saved = p => p.waitForFunction(() => S.em.save === 'ok' && !Object.keys(S.em.pend).length);
const shot = async (p, n, full = true) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: SHOTS + '/' + n + '.png', fullPage: full }); } };
const withPeriod = open => s => { s.docs[B + 'eval/cfg'] = { cur: '2026A', per: { '2026A': { title: 'אסיפת הורים', date: '2027-01-12', open } } }; };
const pages = async (p, n) => { await p.waitForFunction(() => document.body.classList.contains('em-printing')); const b = await p.pdf({ preferCSSPageSize: true, printBackground: true }); if (SHOTS) fs.writeFileSync(SHOTS + '/' + n + '.pdf', b);
  const t = b.toString('latin1'), boxes = t.match(/\/MediaBox\s*\[[^\]]+\]/g) || []; await p.evaluate(() => window.dispatchEvent(new Event('afterprint'))); return { n: (t.match(/\/Type\s*\/Page\b(?!s)/g) || []).length, boxes }; };
const fillDoc = (c, ids, st, txt) => p => p.evaluate(async ([c, ids, st, txt]) => { for (const id of ids) { const f = emForm(S.em.pid, c); f.b.forEach((x, i) => emPut(S.em.pid, c, id, ['b', x.i], i % 4 + 1)); f.s.forEach((x, i) => emPut(S.em.pid, c, id, ['s', x.i], i === 3 ? 9 : (i + 1) % 4 + 1)); EM_X.forEach(x => emPut(S.em.pid, c, id, [x[0]], txt)); emPut(S.em.pid, c, id, ['st'], st); } await emFlush(); }, [c, ids, st, txt]);
const TXT = 'בנכם מביא לכיתה שמחה, מאור פנים ורצון כן לעזור לחבריו בכל עת.';

test('מנהל פותח תקופה; המחנך ממלא כיתה שלמה, יוצא, חוזר, משלים ומדפיס', async () => {
  const a = await open('admin', seed5()); await go(a);
  assert.match(await a.textContent('#main'), /פתיחת תקופת ההערכה הראשונה/);
  await a.selectOption('[data-em="np-h"]', 'A'); await a.fill('[data-em="np-date"]', '2027-01-12'); await a.click('[data-act="em-pnew"]'); await a.waitForSelector('.em-kp');
  const dump = await serverDump(a); const pid = dump.docs[B + 'eval/cfg'].cur; assert.match(pid, /^\d{4}A$/);
  assert.equal(Object.keys(dump.docs[B + 'eval/cfg'].per[pid].forms).length, 5);
  const t = await open('teacherA', { docs: dump.docs, users: dump.users }); await go(t);
  assert.ok((await t.$$eval('.nav [data-tab]', b => b.map(x => x.dataset.tab))).includes('eval'));
  assert.equal(await t.locator('.em-c').count(), 4); assert.match(await t.textContent('.em-tp'), /0 מתוך 4/); await shot(t, 't-list0');
  await t.locator('[data-act="em-open"]').first().click(); await t.waitForSelector('.em-r'); assert.equal(await t.locator('.em-r').count(), 25);
  // בחירה אחת בשורה, וביטול
  const row = t.locator('.em-r').first(); await row.locator('button').nth(0).click(); await row.locator('button').nth(2).click();
  assert.equal(await row.locator('[aria-checked="true"]').count(), 1); await row.locator('button').nth(2).click(); assert.equal(await row.locator('[aria-checked="true"]').count(), 0);
  await saved(t); assert.deepEqual((await serverDoc(t, B + 'eval/' + pid + '_' + keyify(CL[0]))).m.s1.b || {}, {});
  // סיום עם שדות חסרים
  await row.locator('button').nth(1).click(); await t.click('[data-act="em-done"]'); assert.match(await t.textContent('#em-miss'), /חסרים 27 שדות/); await shot(t, 't-miss');
  await t.click('[data-act="em-nav"]:has-text("הבא") >> nth=0'); assert.match(await t.textContent('.em-who'), /לוי|יצחק/);
  await t.click('[data-act="em-nav"]:has-text("הקודם")'); await t.click('[data-act="em-draft"]'); await t.waitForSelector('.em-g'); assert.equal(await t.locator('.em-c[data-s="draft"]').count(), 1);
  // סוגרים וחוזרים
  await t.reload(); await login(t, server.url, 'teacherA').catch(() => {}); await t.evaluate(() => { window.print = () => {}; }); await go(t); assert.equal(await t.locator('.em-c[data-s="draft"]').count(), 1);
  const n = await t.locator('.em-c').count();
  for (let i = 0; i < n; i++) {
    await t.locator('[data-act="em-open"]').nth(i).click(); await t.selectOption('[data-em="fill"][data-k="b"]', '1'); await t.selectOption('[data-em="fill"][data-k="s"]', '2');
    await t.locator('.em-sec[data-k="s"] .em-r').nth(3).locator('button').nth(4).click();
    for (const k of ['xl', 'xg', 'xc']) await t.fill(`[data-em="x"][data-k="${k}"]`, TXT + '\nשורה שנייה.');
    if (!i) { await t.waitForTimeout(400); await shot(t, 't-form'); }
    await t.click('[data-act="em-done"]'); await t.waitForSelector('[data-act="em-redo"]'); await t.click('[data-act="em-back"]');
  }
  assert.equal(await t.locator('.em-c[data-s="done"]').count(), 4); await shot(t, 't-list');
  await t.click('[data-act="em-pcls"]'); const r = await pages(t, 'class-a'); assert.equal(r.n, 4); assert.match(r.boxes[0], /84[12][.\d]* 59[456]/);
  assert.deepEqual(a.errors.concat(t.errors), []); await a.context().close(); await t.context().close();
});

test('הרשאות: מחנך רואה רק את הכיתה שלו; תקופה סגורה — צפייה בלבד; מורה מקצועי ומוסד אחר לא רואים', async () => {
  const t = await open('teacherA', seed5(withPeriod(false))); await go(t); assert.equal(await t.locator('.em-c').count(), 4);
  await t.locator('[data-act="em-open"]').first().click(); assert.match(await t.textContent('.warn'), /סגורה למילוי/); assert.ok(await t.locator('.em-r button').first().isDisabled());
  const m = await open('teacherMath', seed5(withPeriod(true))); assert.ok(!(await m.$$eval('.nav [data-tab]', b => b.map(x => x.dataset.tab))).includes('eval'));
  const h = await open('teacherA', seed5(s => { withPeriod(true)(s); s.docs[B + 'store/config'].v.feats = {}; })); assert.ok(!(await h.$$eval('.nav [data-tab]', b => b.map(x => x.dataset.tab))).includes('eval'));
  assert.equal(await h.evaluate(() => { const i = S.inst; S.inst = 'other'; window.__STAGING__ = false; const r = emInst(); S.inst = i; window.__STAGING__ = true; return r; }), false);
  for (const p of [t, m, h]) { assert.deepEqual(p.errors, []); await p.context().close(); }
});

test('שמירה שנכשלה: חיווי ברור, שום סימון לא אובד, וניסיון חוזר מצליח', async () => {
  const t = await open('teacherA', seed5(withPeriod(true))); await go(t); await t.locator('[data-act="em-open"]').first().click();
  await t.evaluate(() => { window.__fakefs.failWrites = 'unavailable'; }); await t.locator('.em-r').first().locator('button').nth(0).click();
  await t.waitForSelector('#em-save[data-s="err"]'); await t.evaluate(() => { window.__fakefs.failWrites = null; }); await t.locator('.em-r').nth(1).locator('button').nth(3).click(); await saved(t);
  assert.deepEqual((await serverDoc(t, B + 'eval/2026A_' + keyify(CL[0]))).m.s1.b, { b1: 1, b2: 4 }); await t.context().close();
});

test('מנהל: מעקב, סינון, עריכת טופס, התרעה לפני הדפסה, כל חמש הכיתות עם מלל ארוך — עמוד לכל תלמיד', async () => {
  const a = await open('admin', seed5(withPeriod(true))); await go(a);
  const ids = await a.evaluate(() => Object.fromEntries(S.config.classes.map(c => [c, emStudents(S.em.pid, c).map(s => s.id)])));
  const long = (TXT + ' ').repeat(3) + '\n' + TXT; for (const c of CL) await fillDoc(c, ids[c].slice(0, 3), 'done', c === CL[0] ? long : TXT)(a); await fillDoc(CL[1], [ids[CL[1]][3]], 'draft', TXT)(a);
  await a.evaluate(() => render()); assert.deepEqual(await a.$$eval('.em-kp b', b => b.slice(0, 4).map(x => x.textContent)), ['20', '15', '1', '4']); await shot(a, 'a-list');
  await a.selectOption('[data-em="f-st"]', 'draft'); assert.equal(await a.locator('.em-c').count(), 1); await a.selectOption('[data-em="f-st"]', '');
  await a.click('[data-act="em-pall"]'); assert.match(await a.textContent('.em-dl'), /בתהליך \(1\)[\s\S]*טרם התחילו \(4\)/); await shot(a, 'a-dlg', false);
  await a.click('[data-act="em-pgo"][data-id="done"]'); const r = await pages(a, 'all'); assert.equal(r.n, 15);
  const fits = await a.evaluate(() => S.config.classes.map(c => emMeasure(S.em.pid, c, emStudents(S.em.pid, c)[0].id))); assert.ok(fits.every(f => f < 2), 'נכנס לדף: ' + fits);
  // שום תא טקסט לא נחתך
  assert.ok(await a.evaluate(() => { const s = emStage(); s.innerHTML = emSheet(S.em.pid, S.config.classes[3], emStudents(S.em.pid, S.config.classes[3])[0].id); emFit(s.firstChild); const bad = Array.from(s.querySelectorAll('.ems-r>span')).filter(x => x.scrollWidth > x.clientWidth + 1); s.innerHTML = ''; return bad.length === 0; }));
  await a.evaluate(async id => { emPut(S.em.pid, S.config.classes[0], id, ['xg'], 'מילה '.repeat(400)); await emFlush(); }, ids[CL[0]][0]); assert.equal(await a.evaluate(id => emMeasure(S.em.pid, S.config.classes[0], id), ids[CL[0]][0]), 2);
  // בחירת תלמידים
  await a.locator('.em-c input').nth(1).check(); await a.locator('.em-c input').nth(5).check(); await a.click('[data-act="em-psel"]'); assert.equal((await pages(a, 'sel')).n, 2);
  // עריכת טופס לכיתה
  await a.click('[data-act="em-mode"][data-id="form"]'); await a.selectOption('[data-em="edc"]', CL[2]); await a.locator('[data-act="em-ea"][data-k="s"]').click(); await a.locator('[data-em="ei"][data-k="s"]').last().fill('מדעים');
  await a.locator('[data-act="em-eu"][data-k="s"]').last().click(); await shot(a, 'a-form'); await a.click('[data-act="em-es"]'); await settle(a);
  const f = (await serverDoc(a, B + 'eval/cfg')).per['2026A'].forms[keyify(CL[2])].s.map(x => x.n); assert.equal(f.length, 13); assert.equal(f[11], 'מדעים');
  // תקופה חדשה לא דורסת
  const before1 = JSON.stringify(await serverDoc(a, B + 'eval/2026A_' + keyify(CL[1]))); await a.click('[data-act="em-mode"][data-id="per"]'); await a.selectOption('[data-em="np-y"]', '2026'); await a.selectOption('[data-em="np-h"]', 'B'); await a.click('[data-act="em-pnew"]'); await a.waitForFunction(() => S.em.pid === '2026B' && !S.em.busy);
  assert.equal(await a.locator('.em-c[data-s="none"]').count(), 20); await fillDoc(CL[1], [ids[CL[1]][0]], 'draft', TXT)(a); assert.equal(JSON.stringify(await serverDoc(a, B + 'eval/2026A_' + keyify(CL[1]))), before1);
  // היסטוריה בכרטיס
  await a.evaluate(id => { S.cardId = id; goTab('card'); }, ids[CL[1]][0]); await a.waitForSelector('[data-act="em-hprint"]'); assert.equal(await a.locator('[data-act="em-hprint"]').count(), 2);
  await a.locator('[data-act="em-hopen"][data-p="2026A"]').click(); await a.waitForSelector('.em-r'); assert.match(await a.textContent('.em-who'), /מחצית א׳/);
  assert.deepEqual(a.errors, []); await a.context().close();
});

test('טלפון: הטופס בלי גלילה לצדדים', async () => {
  const t = await open('teacherA', seed5(withPeriod(true)), { width: 375, height: 760, mobile: true }); await go(t); await t.locator('[data-act="em-open"]').first().click(); await t.waitForTimeout(350); await shot(t, 'm-form');
  assert.ok(await t.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); assert.deepEqual(t.errors, []); await t.context().close();
});
