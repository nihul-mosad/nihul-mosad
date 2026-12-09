// רמזור התנהגות אוטומטי (v73): הגדרות אצל המנהל, 4 צבעים, חישוב מהאירועים, תצוגה בכרטיס ליד הערכת המחנך.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

const addEv = (sid, type, kind, sev, d) => { const s = studentById(sid); S.events.push({ id: 'x' + Math.random(), sid, sname: s.name, cls: s.cls, type, typeName: (evTypes().find(t => t.id === type) || {}).name || type, kind, sev, date: daysAgo(d), time: '10:00' }); };

test('חישוב: ניקוד, קיזוז שבח עם תקרה, ספים של 4 צבעים, קו אדום, חלון זמן', async () => {
  const page = await newPage(browser, { width: 1366, height: 768 });
  await login(page, server.url, 'admin');
  const r = await page.evaluate(src => {
    const addEv = eval(src); const sid = S.students[0].id; S.events = S.events.filter(e => e.sid !== sid);
    S.config.lightPolicy = { on: true, days: 14, posPer: 2, posCap: 3, levels: [{ n: 'ירוק', from: 0 }, { n: 'צהוב', from: 4 }, { n: 'כתום', from: 7 }, { n: 'אדום', from: 10 }], w: { e1: 2 }, red: { e6: true } };
    const out = [];
    addEv(sid, 'e1', 'neg', 1, 1); addEv(sid, 'e1', 'neg', 1, 2); out.push(autoLight(sid));          // 2+2 = 4 → צהוב
    addEv(sid, 'p1', 'pos', 1, 1); addEv(sid, 'p1', 'pos', 1, 1); out.push(autoLight(sid));          // שבח 2 → קיזוז 1 → 3 → ירוק
    addEv(sid, 'e3', 'neg', 2, 3); addEv(sid, 'e3', 'neg', 2, 3); out.push(autoLight(sid));          // 4+4−1 = 7 → כתום
    addEv(sid, 'e1', 'neg', 1, 30); out.push(autoLight(sid));                                         // מחוץ לחלון — לא משנה
    addEv(sid, 'e6', 'neg', 3, 5); out.push(autoLight(sid));                                          // קו אדום → אדום
    return out.map(L => [L.score, L.i, L.lv.n, !!L.redLine]);
  }, addEv.toString());
  assert.deepEqual(r[0], [4, 1, 'צהוב', false]);
  assert.deepEqual(r[1], [3, 0, 'ירוק', false]);
  assert.deepEqual(r[2], [7, 2, 'כתום', false]);
  assert.deepEqual(r[3], [7, 2, 'כתום', false]);
  assert.equal(r[4][1], 3); assert.equal(r[4][3], true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('הגדרות: המנהל משנה שמות/ספים/נקודות, תצוגה מקדימה, שמירה; הכרטיס מציג את שני הרמזורים', async () => {
  const page = await newPage(browser, { width: 1366, height: 768 });
  await login(page, server.url, 'admin');
  await page.evaluate(() => { S.tab = 'settings'; render(); });
  assert.ok(await page.$('#lt-card'));
  assert.equal(await page.$$eval('#lt-card .lt-lv > div', x => x.length), 4);
  // כבוי כברירת מחדל: הכרטיס לא מציג
  await page.evaluate(() => { S.tab = 'card'; S.cardId = S.students[0].id; render(); });
  assert.equal(await page.$('.lt-link'), null);
  await page.evaluate(() => { S.tab = 'settings'; render(); });
  await page.check('#lt-on'); await page.fill('#lt-n2', 'כתום'); await page.fill('#lt-f1', '3');
  await page.fill('[data-ltw="e1"]', '5'); await page.check('[data-ltr="e6"]');
  await page.click('[data-act="lt-preview"]');
  assert.equal(await page.evaluate(() => (S.config.lightPolicy || {}).on), undefined, 'תצוגה מקדימה לא שומרת');
  await page.click('[data-act="lt-save"]');
  const P = await page.evaluate(() => S.config.lightPolicy);
  assert.equal(P.on, true); assert.equal(P.levels[1].from, 3); assert.equal(P.levels[2].n, 'כתום'); assert.equal(P.w.e1, 5); assert.equal(P.red.e6, true);
  await page.evaluate(() => { S.tab = 'card'; S.cardId = S.students[0].id; render(); });
  assert.ok(await page.$('.lt-link')); assert.ok(await page.$('.s3-hero .lt-b'));
  assert.equal(await page.$('.lt-cmp'), null, 'פירוט הרמזור לא בכרטיס הכללי');
  await page.click('.lt-link');
  assert.equal(await page.evaluate(() => S.tab), 'light');
  assert.ok(await page.$('.lt-cmp.one')); assert.doesNotMatch(await page.textContent('.lt-cmp'), /הערכת המחנך/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('הרשאות: מורה לא רואה את הגדרות הרמזור; מחנך רואה את הרמזור בכרטיס של תלמיד בכיתה שלו', async () => {
  const page = await newPage(browser, { width: 1366, height: 768 });
  await login(page, server.url, 'teacherA');
  const r = await page.evaluate(() => { S.config.lightPolicy = { on: true };
    const tabs = tabsFor().map(t => t[0]); const sid = myStudents()[0].id; S.tab = 'card'; S.cardId = sid; render();
    return { settings: tabs.includes('settings'), block: !!document.querySelector('.lt-link') }; });
  assert.equal(r.settings, false);
  assert.equal(r.block, true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('השקה: ארכיון, קיזוז רלוונטי, מעקב לפי ימי נוכחות ומדרג נפרד', async () => {
  const page = await newPage(browser, { width: 1366, height: 768 });
  await login(page, server.url, 'admin');
  const data = await page.evaluate(() => {
    const sid = S.students[0].id;
    const make = (id, type, kind, ago, extra = {}) => ({
      id, sid, type, kind, date: daysAgo(ago), sev: kind === 'pos' ? 1 : 3, ...extra
    });
    S.config.lightPolicy = { on: true, days: 30, climate: {
      start: daysAgo(15), languageDays: 2, violenceDays: 3
    } };
    S.events = [
      make('archive', 'e6', 'neg', 16),
      make('v1', 'e6', 'neg', 9, { handled: true }),
      make('v2', 'e6', 'neg', 7, { handled: true }),
      make('language', 'e4', 'neg', 1),
      make('disruption', 'e1', 'neg', 6),
      make('other-praise', 'p2', 'pos', 5),
      make('relevant-1', 'p3', 'pos', 4),
      make('relevant-2', 'p3', 'pos', 3)
    ];
    S.evArch = []; S.pv = []; delete S.config.evArch;
    S.att = {}; S.latt = {}; LIDX = null;
    S.att[daysAgo(6)] = { [sid]: 'present' };
    S.att[daysAgo(5)] = { [sid]: 'absent' };
    S.latt[daysAgo(4)] = { ['l:' + sid]: 'late' };
    evSplit();
    const before = autoLight(sid);
    S.att[daysAgo(3)] = { [sid]: 'present' };
    const after = autoLight(sid);
    S.events.push(make('v3', 'e6', 'neg', 0));
    const repeat = autoLight(sid);
    return {
      archive: S.evArch.map(e => e.id),
      ordinary: [before.neg, before.offset, before.score],
      initial: [before.i, before.follow[1].days, before.follow[1].count],
      after: [after.i, after.follow[1].days, after.follow[1].count],
      repeat: [repeat.i, repeat.follow[1].count, repeat.follow[1].handled],
      card: ltClimateBlock(sid, repeat, ltPolicy())
    };
  });
  assert.deepEqual(data.archive, ['archive']);
  assert.deepEqual(data.ordinary, [3, 1, 2]);
  assert.deepEqual(data.initial, [2, 2, 2]);
  assert.deepEqual(data.after, [1, 3, 2]);
  assert.deepEqual(data.repeat, [2, 3, false]);
  assert.match(data.card, /זימון ההורים לפגישה/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
