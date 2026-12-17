// רמזור — נוסח ההודעה להורים (v87): מבנה, התאמה לכל צבע, ספירת אירועים חוזרים, הסתרת סעיף ריק,
// ושליחה/העתקה מהנוסח הערוך. מנגנון החישוב לא נבדק כאן ולא משתנה — מדמים את תוצאתו.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, newPage, login } from './helpers.mjs';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser.close(); server.srv.close(); });

const NEXT = ['המשך הקפדה על כללי ההתנהגות', 'פנייה למחנך לקבלת הדרכה', 'פנייה למחנך לקבלת דרך תשובה', 'בניית דרך משותפת עם ההורים'];
const END = ['שמחים בהצלחתו של בנכם', 'ותעודדו אותו להתקדם בחזרה לירוק', 'ותחזקו אותו בדרך לשיפור ולהצלחה', 'אנו רואים חשיבות רבה בשיתוף פעולה'];
const ICON = ['🟢', '🟡', '🟠', '🔴'];

// מחזיר את הנוסח לתלמיד הראשון, כשתוצאת החישוב מדומה (צבע + רשימת אירועים)
async function textFor(page, i, evs) {
  return page.evaluate(([i, evs]) => {
    const real = window.autoLight, s = S.students[0];
    window.autoLight = (sid, P) => ({ i, lv: P.levels[i], evs, from: '2026-12-01', follow: [] });
    try { return { t: ltParentText(s.id), name: s.name, hr: (S.config.homeroom || {})[s.cls] || '' }; } finally { window.autoLight = real; }
  }, [i, evs]);
}
const ev = (typeName, kind, date) => ({ typeName, kind, date, sev: 1 });

test('נוסח להורים: מבנה מלא, נתונים מהמערכת, ספירת אירועים חוזרים', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  const evs = [ev('הפרעה בשיעור', 'neg', '2026-12-10'), ev('עזר לחבר', 'pos', '2026-12-09'), ev('הפרעה בשיעור', 'neg', '2026-12-05'), ev('עזר לחבר', 'pos', '2026-12-04'), ev('עזר לחבר', 'pos', '2026-12-03'), ev('איחור', 'neg', '2026-12-02')];
  const { t, name, hr } = await textFor(page, 1, evs);
  const lines = t.split('\n');
  assert.equal(lines[0], '*🚦 הרמזור האישי – בדרך להצלחה!*');
  assert.equal(lines[1], 'תלמוד תורה חב"ד עפולה');
  assert.match(t, /הורים יקרים, שלום וברכה!/);
  assert.match(t, new RegExp('של בנכם, \\*' + name + '\\*, לתקופה שבין 01\\.12\\.2026 ל־\\d\\d\\.\\d\\d\\.\\d{4}\\.'));
  assert.match(t, /🟡 \*מצב הרמזור הנוכחי: צהוב\*/);
  assert.match(t, /\*⭐ נקודות לשבח:\*\n• עזר לחבר \(3\)/);
  assert.match(t, /\*🎯 נקודות הדורשות שיפור:\*\n• איחור\n• הפרעה בשיעור \(2\)/);
  assert.match(t, /\*הצעד הבא:\* פנייה למחנך לקבלת הדרכה ושיפור בנקודות הדורשות חיזוק\./);
  assert.match(t, /בתודה על השותפות החינוכית,/);
  assert.ok(lines[lines.length - 1] === 'תלמוד תורה חב"ד עפולה');
  if (hr) assert.equal(lines[lines.length - 2], hr, 'שם המחנך לפני שם המוסד');
  assert.doesNotMatch(t, /נק׳|ניקוד|\d+ נקודות/, 'בלי ניקוד פנימי');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('נוסח להורים: הצעד הבא ומשפט הסיום מתאימים לכל אחד מארבעת הצבעים', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  for (let i = 0; i < 4; i++) {
    const { t } = await textFor(page, i, [ev('איחור', 'neg', '2026-12-02')]);
    assert.ok(t.includes(ICON[i] + ' *מצב הרמזור הנוכחי:'), 'אייקון צבע ' + i);
    assert.ok(t.includes(NEXT[i]), 'הצעד הבא לצבע ' + i);
    assert.ok(t.includes(END[i]), 'משפט סיום לצבע ' + i);
    NEXT.forEach((x, j) => { if (j !== i) assert.ok(!t.includes(x), 'רק הנוסח של הצבע הנכון'); });
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('נוסח להורים: סעיף בלי דיווחים מוסתר', async () => {
  const page = await newPage(browser);
  await login(page, server.url, 'admin');
  let { t } = await textFor(page, 0, [ev('עזר לחבר', 'pos', '2026-12-03')]);
  assert.match(t, /נקודות לשבח/); assert.doesNotMatch(t, /נקודות הדורשות שיפור/);
  ({ t } = await textFor(page, 2, [ev('איחור', 'neg', '2026-12-03')]));
  assert.doesNotMatch(t, /נקודות לשבח/); assert.match(t, /נקודות הדורשות שיפור/);
  ({ t } = await textFor(page, 0, []));
  assert.doesNotMatch(t, /נקודות לשבח|נקודות הדורשות שיפור/);
  assert.match(t, /\*הצעד הבא:\*/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('נוסח להורים: וואטסאפ והעתקה שולחים את הנוסח הערוך, ושום דבר לא נשלח בלי לחיצה', async () => {
  const page = await newPage(browser, { width: 390, height: 844, mobile: true });
  await login(page, server.url, 'teacherA');
  const sid = await page.evaluate(() => {
    const s = S.students.find(x => x.cls === S.config.classes[0]);
    if (!s.fatherPhone && !s.motherPhone) s.fatherPhone = '0501234567';
    S.events.push({ id: 'pm1', sid: s.id, sname: s.name, cls: s.cls, date: daysAgo(1), time: '10:00', ts: Date.now(), tk: '', type: 'p1', typeName: 'צל"ש', kind: 'pos', sev: 1 });
    S.config.lightPolicy = { on: true };
    window.__open = []; window.open = u => window.__open.push(u);
    window.__clip = null; navigator.clipboard.writeText = async x => { window.__clip = x; };
    S.ltStu = s.id; S.tab = 'light'; render(); return s.id;
  });
  assert.equal(await page.evaluate(() => window.__open.length), 0, 'אין שליחה אוטומטית');
  await page.click('[data-act="lt-msg"]');
  const auto = await page.inputValue('#lt-msg-t');
  assert.match(auto, /הרמזור האישי – בדרך להצלחה!/);
  assert.equal(await page.evaluate(() => window.__open.length), 0, 'פתיחת ההודעה לא שולחת');
  const edited = auto.replace('הורים יקרים, שלום וברכה!', 'הורים יקרים, שלום וברכה! (נערך ידנית)');
  await page.fill('#lt-msg-t', edited);
  await page.click('[data-act="lt-copy"]');
  assert.equal(await page.evaluate(() => window.__clip), edited, 'העתקה של הנוסח הערוך');
  await page.click('[data-act="lt-wa"]');
  const u = decodeURIComponent(await page.evaluate(() => window.__open[0]));
  assert.ok(u.includes('(נערך ידנית)'), 'וואטסאפ עם הנוסח הערוך');
  assert.ok(u.includes('*🚦 הרמזור האישי'), 'סימני ההדגשה של וואטסאפ נשמרים');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
