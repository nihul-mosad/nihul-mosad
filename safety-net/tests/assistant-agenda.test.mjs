// עוזר אישי — יומן ופעולות: המנהל מדווח בצ'אט, "השרת" המדומה מחזיר פריטים לרישום (כלי record),
// והמערכת רושמת: פגישה ליומן העוזר (עם קישור ליומן Google), משימה למשימות שלי, ביטול, ושאלת מעקב אחרי פגישה שעברה.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

const mock = () => {
  window.__FAKE_FN = window.__FAKE_FN || {};
  window.__chatReqs = [];
  window.__FAKE_FN.assistChat = async req => {
    window.__chatReqs.push(JSON.parse(JSON.stringify(req)));
    const q = req.messages[req.messages.length - 1].content;
    const st = (typeof S !== 'undefined' && S.students[0]) || { name: '' };
    if (q.includes('זומנה')) return { text: 'רשמתי את הפגישה ומשימת הכנה.', items: [
      { kind: 'event', title: 'פגישה עם אבי של ' + st.name, date: '2030-01-08', time: '16:00', dur: 30, student: st.name, with: 'אבא' },
      { kind: 'task', title: 'להכין דף מעקב ל' + st.name, due: '2030-01-07' }] };
    const m = /\[([A-Za-z0-9]+)\][^\n]*\n?/.exec((req.context.split('## שאלת מעקב פתוחה')[1] || ''));
    if (m) return { text: '', items: [{ kind: 'followup', item_id: m[1], summary: 'הפגישה הייתה טובה; סוכם על מעקב שבועי.' }, { kind: 'task', title: 'מעקב שבועי' }] };
    return { text: 'בסדר.' };
  };
};
async function open() {
  const page = await newPage(browser, { width: 1280, height: 900 });
  await page.addInitScript(mock);
  await login(page, server.url, 'admin');
  return page;
}

test('עוזר: דיווח על פגישה נרשם ליומן ולמשימות, עם קישור ליומן Google, וביטול מחזיר הכל', async () => {
  const page = await open();
  const tasks0 = await page.evaluate(() => S.tasks.length);
  await page.click('#chatFab');
  await page.fill('#chatIn', 'זומנה פגישה עם אבא של התלמיד ביום שלישי ב-16:00');
  await page.press('#chatIn', 'Enter');
  await page.waitForSelector('#chatPane .ch-card');
  const href = await page.getAttribute('#chatPane .ch-card a', 'href');
  assert.match(href, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);
  assert.match(href, /dates=20300108T160000\/20300108T163000/);
  const ag = await page.evaluate(async () => (await FS.doc(IB() + 'assist/' + S.me.id + '/meta/agenda').get()).data().m);
  const items = Object.values(ag);
  assert.equal(items.length, 1);
  assert.equal(items[0].time, '16:00');
  assert.ok(items[0].sid, 'התלמיד זוהה ברשימה');
  assert.equal(await page.evaluate(() => S.tasks.length), tasks0 + 1);
  // ההקשר לשאלה הבאה כולל את היומן
  await page.fill('#chatIn', 'מה יש לי?');
  await page.press('#chatIn', 'Enter');
  await page.waitForFunction(() => window.__chatReqs.length === 2);
  assert.ok((await page.evaluate(() => window.__chatReqs[1].context)).includes('## היומן שלי'));
  // ביטול
  await page.click('#chatPane [data-ch="ag-undo"]');
  await page.waitForFunction(() => Object.keys(CHAT.ag).length === 0);
  assert.equal(await page.evaluate(() => S.tasks.length), tasks0);
  const left = await page.evaluate(async () => (await FS.doc(IB() + 'assist/' + S.me.id + '/meta/agenda').get()).data().m);
  assert.deepEqual(left, {});
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('עוזר: אחרי פגישה שעברה הוא שואל איך היה, והתשובה נשמרת על הפגישה', async () => {
  const page = await open();
  await page.evaluate(async () => {
    const d = new Date(); d.setDate(d.getDate() - 1);
    await FS.doc(IB() + 'assist/' + S.me.id + '/meta/agenda').set({ m: { pastMeet1: { title: 'שיחה עם המחנך', date: iso(d), time: '10:00', dur: 30, ts: 1 } } });
    CHAT.ag = null; chatPaint();
  });
  await page.waitForSelector('#chatFab .ch-badge');
  assert.equal(await page.textContent('#chatFab .ch-badge'), '1');
  await page.click('#chatFab');
  await page.waitForSelector('#chatPane .ch-m[data-r="assistant"]');
  assert.match(await page.textContent('#chatPane .ch-m[data-r="assistant"]'), /איך היה/);
  await page.fill('#chatIn', 'היה טוב, סיכמנו מעקב שבועי');
  await page.press('#chatIn', 'Enter');
  await page.waitForFunction(() => CHAT.ag.pastMeet1 && CHAT.ag.pastMeet1.followup);
  assert.ok((await page.evaluate(() => window.__chatReqs[0].context)).includes('pastMeet1'));
  const saved = await page.evaluate(async () => (await FS.doc(IB() + 'assist/' + S.me.id + '/meta/agenda').get()).data().m.pastMeet1);
  assert.match(saved.followup, /מעקב שבועי/);
  assert.equal(await page.$('#chatFab .ch-badge'), null);
  // מסך היומן
  await page.click('#chatPane [data-ch="ag"]');
  assert.match(await page.textContent('#chatPane .ch-ag'), /שיחה עם המחנך/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('עוזר: ההקשר כולל דיווח נוכחות לפי מורה (לפי מערכת השעות)', async () => {
  const page = await open();
  const r = await page.evaluate(() => {
    let i = 1; while (dow(daysAgo(i)) > 5) i++;
    const d = daysAgo(i), dw = dow(d);
    const c = S.config.classes[0], st = S.students.filter(s => s.cls === c);
    S.timetable = [{ id: 'Lt1', day: dw, period: 1, teacher: 'מורה בדיקה', classes: [c] }, { id: 'Lt2', day: dw, period: 2, teacher: 'מורה שני', classes: [c] }];
    S.latt[d] = Object.assign({}, S.latt[d] || {}); S.latt[d]['Lt1:' + st[0].id] = 'p';
    return chatContext();
  });
  {
    assert.match(r, /## דיווח נוכחות לפי מורה/);
    assert.match(r, /מורה בדיקה: דווחו 1 מתוך 1/);
    assert.match(r, /מורה שני: דווחו 0 מתוך 1 שיעורים \(0%\) · לא דווחו 1/);
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('כלי AI: מנהל שאינו מורשה לא רואה עוזר, סיכום להורים או ניתוח אוטומטי', async () => {
  const page = await newPage(browser, { width: 1280, height: 900 });
  await page.addInitScript(() => { window.__AI_STRICT = true; });
  await login(page, server.url, 'admin');
  assert.equal(await page.$('#chatFab'), null, 'אין כפתור עוזר');
  const r = await page.evaluate(() => ({ ai: aiOn(), adm: isAdmin() }));
  assert.equal(r.ai, false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('עוזר: ההקשר כולל מערכת שעות, רמזור לכל תלמיד והדוח התקופתי, והיומן נשאר לפניהם', async () => {
  const page = await open();
  const c = await page.evaluate(async () => {
    await FS.doc(IB() + 'assist/' + S.me.id + '/meta/agenda').set({ m: { m1: { title: 'פגישת בדיקה', date: iso(new Date()), time: '23:59', dur: 30, ts: 1 } } });
    CHAT.ag = null; await agLoad(); return chatContext();
  });
  assert.match(c, /## מערכת השעות \(שבועית\)/);
  assert.match(c, /### יום ראשון \(מלמדים: /);
  assert.match(c, /- שיעור 1 \(\d\d:\d\d–\d\d:\d\d\): /);
  assert.match(c, /רמזור התנהגות: /);
  assert.match(c, /## הדוח התקופתי מלשונית "דוחות וניתוחים"/);
  assert.doesNotMatch(c, /הנחיה למודל/);
  assert.ok(c.indexOf('## היומן שלי') > -1 && c.indexOf('## היומן שלי') < c.indexOf('## מערכת השעות'), 'היומן לפני החלקים הגדולים');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
