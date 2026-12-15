// עוזר צ'אט למנהל — בסביבת הניסוי המקומית, עם "שרת" מדומה (window.__FAKE_FN.assistChat, בלי AI ובלי רשת):
// רק למנהל; שאלה ותשובה; מה נשלח לשרת (בלי טלפונים ושמות הורים); שגיאה מחזירה את השאלה; ידע המוסד נשמר; יציאה מנקה.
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
    await new Promise(r => setTimeout(r, 30));
    if (window.__chatFail) { const e = new Error('יותר מדי בקשות ל-Claude. נסו שוב בעוד דקה'); e.code = 'functions/resource-exhausted'; throw e; }
    return { text: 'יש **' + req.messages.length + '** הודעות בשיחה.', usage: { in: 1, out: 1 } };
  };
};
async function open(who = 'admin', opt = {}) {
  const page = await newPage(browser, Object.assign({ width: 1280, height: 900 }, opt));
  await page.addInitScript(mock);
  await login(page, server.url, who);
  return page;
}

test('צ\'אט: הכפתור מופיע רק למנהל', async () => {
  const page = await open();
  assert.ok(await page.isVisible('#chatFab'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
  const t = await open('teacherA');
  assert.equal(await t.$('#chatFab'), null);
  assert.deepEqual(t.errors, []);
  await t.context().close();
});

test('צ\'אט: שאלה, תשובה ושיחה ממשיכה; מה שנשלח לשרת', async () => {
  const page = await open();
  const who = await page.evaluate(() => { const s = S.students.find(x => x.fatherPhone) || S.students[0]; return { name: s.name, phone: s.fatherPhone, father: s.father }; });
  await page.click('#chatFab');
  await page.fill('#chatIn', 'כמה תלמידים יש?');
  await page.press('#chatIn', 'Enter');
  await page.waitForSelector('#chatPane .ch-m[data-r="assistant"]');
  assert.match(await page.innerHTML('#chatPane .ch-m[data-r="assistant"]'), /<b>1<\/b>/);
  await page.fill('#chatIn', 'ועוד שאלה');
  await page.click('#chatPane [data-ch="send"]');
  await page.waitForFunction(() => document.querySelectorAll('#chatPane .ch-m[data-r="assistant"]').length === 2);
  const reqs = await page.evaluate(() => window.__chatReqs);
  assert.equal(reqs.length, 2);
  assert.deepEqual(reqs[1].messages.map(m => m.role), ['user', 'assistant', 'user']);
  assert.equal(reqs[1].inst, await page.evaluate(() => S.inst));
  assert.ok(reqs[0].context.includes(who.name), 'שמות התלמידים בנתונים');
  if (who.phone) assert.ok(!reqs[0].context.includes(who.phone) && !reqs[0].context.includes(who.phone.replace(/\D/g, '')), 'טלפון נשלח');
  if (who.father) assert.ok(!reqs[0].context.includes(who.father + ' '), 'שם הורה נשלח');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('צ\'אט: שגיאה מציגה הודעה ומחזירה את השאלה לתיבה', async () => {
  const page = await open();
  await page.evaluate(() => { window.__chatFail = true; });
  await page.click('#chatFab');
  await page.fill('#chatIn', 'שאלה שתיכשל');
  await page.press('#chatIn', 'Enter');
  await page.waitForSelector('#chatPane .ch-m[data-r="error"]');
  assert.match(await page.textContent('#chatPane .ch-m[data-r="error"]'), /יותר מדי בקשות/);
  assert.equal(await page.inputValue('#chatIn'), 'שאלה שתיכשל');
  assert.equal(await page.$('#chatPane .ch-m[data-r="user"]'), null);
  await page.evaluate(() => { window.__chatFail = false; });
  await page.press('#chatIn', 'Enter');
  await page.waitForSelector('#chatPane .ch-m[data-r="assistant"]');
  const reqs = await page.evaluate(() => window.__chatReqs);
  assert.deepEqual(reqs[1].messages.map(m => m.role), ['user'], 'הודעת השגיאה נשלחה לשרת');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('צ\'אט: ידע המוסד נשמר למסמך של המנהל, ויציאה מסירה את הכפתור', async () => {
  const page = await open();
  await page.click('#chatFab');
  await page.click('#chatPane [data-ch="kb"]');
  await page.waitForSelector('#chatKb');
  await page.fill('#chatKb', 'ההפסקה הגדולה ב-10:10.');
  await page.click('#chatPane [data-ch="kb-save"]');
  await page.waitForFunction(() => !CHAT.kbDirty && !CHAT.kbSaving);
  const saved = await page.evaluate(async () => (await FS.doc(IB() + 'assist/' + S.me.id + '/meta/kb').get()).data().text);
  assert.equal(saved, 'ההפסקה הגדולה ב-10:10.');
  await page.click('#chatPane [data-ch="kb-back"]');
  assert.ok(await page.$('#chatIn'));
  await page.click('#chatPane [data-ch="close"]');
  assert.ok(await page.isVisible('#chatFab'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('צ\'אט: בנייד הכפתור לא מסתיר את סרגל הניווט התחתון', async () => {
  const page = await open('admin', { width: 390, height: 800, mobile: true });
  const fab = await page.$eval('#chatFab', e => e.getBoundingClientRect().bottom);
  const nav = await page.$eval('#bnav', e => e.getBoundingClientRect().top);
  assert.ok(fab <= nav, 'הכפתור עולה על הסרגל');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
