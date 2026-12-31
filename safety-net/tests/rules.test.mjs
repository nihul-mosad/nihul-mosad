// בדיקות לחוקי האבטחה (firestore.rules) מול Firebase Emulator.
// דורש אמולטור פעיל: npm run test:rules (מפעיל אותו אוטומטית). רץ ב-GitHub Actions ובמחשב של המפתח.
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { buildSeed, USERS, INST, keyify, CLASSES } from '../seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let env;
const B = 'insts/' + INST + '/';
const ckA = keyify(CLASSES[0]), ckC = keyify(CLASSES[2]);
const tkA = keyify(USERS.teacherA.teacher), tkM = keyify(USERS.teacherMath.teacher);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-nihul',
    firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(path.join(here, '..', '..', 'firestore.rules'), 'utf8') }
  });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const { docs } = buildSeed();
    for (const p of Object.keys(docs)) await db.doc(p).set(docs[p]);
    await db.doc(B + 'att/L2026-10_' + ckA + '_' + tkA).set({ d: { '2026-10-20': { 'L011:s1': 'present' } } });
  });
});
after(async () => { if (env) await env.cleanup(); });

const as = uid => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('אורח (לא מחובר) לא קורא שום נתון של המוסד', async () => {
  await assertFails(anon().doc(B + 'cls/' + ckA).get());
  await assertFails(anon().doc(B + 'store/config').get());
  await assertFails(anon().collection(B + 'att').get());
});
test('משתמש מחובר שאינו חבר במוסד נחסם', async () => {
  await assertFails(as('U_STRANGER').doc(B + 'roster/' + ckA).get());
});
test('מחנך קורא את פרטי הכיתה שלו בלבד', async () => {
  await assertSucceeds(as(USERS.teacherA.uid).doc(B + 'cls/' + ckA).get());
  await assertFails(as(USERS.teacherA.uid).doc(B + 'cls/' + ckC).get());
});
test('מורה מקצועי רואה שמות (roster) אבל לא פרטי הורים (cls)', async () => {
  await assertSucceeds(as(USERS.teacherMath.uid).doc(B + 'roster/' + ckC).get());
  await assertFails(as(USERS.teacherMath.uid).doc(B + 'cls/' + ckA).get());
});
test('מורה שלא מלמד בכיתה יכול לכתוב רק אירועים (ev), לא נוכחות', async () => {
  const db = as(USERS.teacherMath.uid), p = B + 'att/L2026-11_' + ckC + '_' + tkM;
  await assertSucceeds(db.doc(p).set({ ev: { e1: { sid: 's9', type: 'e3' } } }));
  await assertFails(db.doc(p).set({ d: { '2026-11-01': { 'X:s9': 'absent' } } }, { merge: true }));
});
test('מורה לא כותב למסמך נוכחות של מורה אחר', async () => {
  await assertFails(as(USERS.teacherMath.uid).doc(B + 'att/L2026-10_' + ckA + '_' + tkA).set({ d: {} }, { merge: true }));
});
test('רק מנהל כותב להגדרות; חבר רגיל רק קורא', async () => {
  await assertSucceeds(as(USERS.teacherA.uid).doc(B + 'store/config').get());
  await assertFails(as(USERS.teacherA.uid).doc(B + 'store/config').set({ v: {} }));
  await assertSucceeds(as(USERS.admin.uid).doc(B + 'store/config').set({ v: { name: 'x', classes: [] } }, { merge: true }));
});
test('מורה לא משנה את ההרשאות של עצמו', async () => {
  await assertFails(as(USERS.teacherA.uid).doc(B + 'members/' + USERS.teacherA.uid).set({ role: 'admin' }, { merge: true }));
});
test('ממצא מ3 (תיעוד מצב קיים): מסמך כניסה קריא בלי התחברות, אבל אי אפשר לרשום את כולם', async () => {
  await assertSucceeds(anon().doc('logins/' + INST + '_admin').get());
  await assertFails(anon().collection('logins').get());
});

test('סיכומים ששותפו (sums): מנהל כותב; מחנך הכיתה קורא בלבד; מורה מקצועי ומחנך של כיתה אחרת חסומים', async () => {
  const idA = B + 'sums/2026_' + ckA, idC = B + 'sums/2026_' + ckC;
  const item = { m: { x1: { id: 'x1', sid: 's1', cls: 'כיתה א׳', text: 'סיכום', date: '2026-11-05', ts: 1, by: 'מנהל', to: USERS.teacherA.teacher } } };
  await assertSucceeds(as(USERS.admin.uid).doc(idA).set(item, { merge: true }));
  await assertSucceeds(as(USERS.admin.uid).doc(idC).set(item, { merge: true }));
  await assertSucceeds(as(USERS.teacherA.uid).doc(idA).get());
  await assertFails(as(USERS.teacherA.uid).doc(idC).get());
  await assertFails(as(USERS.teacherA.uid).doc(idA).set({ m: { x2: { id: 'x2' } } }, { merge: true }));
  await assertFails(as(USERS.teacherA.uid).doc(idA).delete());
  await assertFails(as(USERS.teacherMath.uid).doc(idA).get());
  await assertFails(as(USERS.teacherA.uid).collection(B + 'sums').get());
  await assertFails(anon().doc(idA).get());
});

// שעון נוכחות לצוות: הדפדפן לא כותב החתמות ולא רואה קודים — רק המנהל, והשרת (clockPunch) כותב בעצמו
test('שעון נוכחות: אורח ומורה לא קוראים ולא כותבים קודים, החתמות ובקשות היעדרות', async () => {
  for (const db of [anon(), as(USERS.teacherA.uid)]) {
    await assertFails(db.doc(B + 'clockcodes/1234').get());
    await assertFails(db.doc(B + 'clockcodes/1234').set({ sid: 'X', name: 'מזויף' }));
    await assertFails(db.collection(B + 'punch').get());
    await assertFails(db.collection(B + 'punch').add({ sid: 'X', type: 'in', t: 1 }));
    await assertFails(db.collection(B + 'absreq').add({ sid: 'X', status: 'approved' }));
    await assertFails(db.collection(B + 'absreq').get());
    await assertFails(db.collection(B + 'clockguard').get());
  }
});
test('שעון נוכחות: המנהל מנהל קודים, מתקן החתמות ומאשר בקשות; ומזין היעדרות בשם עובד', async () => {
  const db = as(USERS.admin.uid);
  await assertSucceeds(db.doc(B + 'clockcodes/1234').set({ sid: 'S1', name: 'משה', active: true }));
  await assertSucceeds(db.doc(B + 'clockcodes/1234').get());
  await assertSucceeds(db.doc(B + 'punch/P1').set({ sid: 'S1', type: 'in', t: 1, src: 'manual' }));
  await assertSucceeds(db.collection(B + 'punch').get());
  await assertSucceeds(db.collection(B + 'absreq').add({ sid: 'S1', status: 'approved', src: 'manual' }));
  await env.withSecurityRulesDisabled(async ctx => { await ctx.firestore().doc(B + 'absreq/A1').set({ sid: 'S1', status: 'pending' }); });
  await assertSucceeds(db.doc(B + 'absreq/A1').update({ status: 'approved' }));
  await assertFails(db.doc(B + 'clockguard/G1').set({ fails: 0 }));
});
test('גרסאות מערכת שעות (store/ttv_*): רק מנהל קורא וכותב; מורה ואורח חסומים; המערכת הפעילה עדיין קריאה למורה', async () => {
  const adm = as(USERS.admin.uid), t = as(USERS.teacherA.uid);
  await assertSucceeds(adm.doc(B + 'store/ttv_v1').set({ name: 'טיוטה', status: 'draft', lessons: [{ id: 'a', day: 0, period: 1, classes: ['x'] }] }));
  await assertSucceeds(adm.doc(B + 'store/ttv_index').set({ m: { v1: { name: 'טיוטה', status: 'draft' } } }));
  await assertSucceeds(adm.doc(B + 'store/ttv_v1').get());
  await assertFails(t.doc(B + 'store/ttv_v1').get());
  await assertFails(t.doc(B + 'store/ttv_index').get());
  await assertFails(t.doc(B + 'store/ttv_v1').set({ name: 'x' }));
  await assertFails(anon().doc(B + 'store/ttv_v1').get());
  await assertSucceeds(t.doc(B + 'store/timetable').get());
  await assertSucceeds(adm.doc(B + 'store/ttv_v1').delete());
});
test('תעודות הצטיינות (cert): מחנך כותב וקורא רק בכיתה שלו; לא מעביר לכיתה אחרת ולא מוחק; מורה מקצועי חסום; מנהל — הכול', async () => {
  const rec = ck => ({ sid: 's1', ck, cls: 'x', name: 'תלמיד', week: '2026-12-13', by: 'מלמד', at: 1, praise: [], note: '', bless: 'ברכה', dv: 1 });
  const ta = as(USERS.teacherA.uid), tm = as(USERS.teacherMath.uid), ad = as(USERS.admin.uid);
  await assertSucceeds(ta.doc(B + 'cert/2026-12-13_s1').set(rec(ckA)));
  await assertSucceeds(ta.collection(B + 'cert').where('ck', '==', ckA).get());
  await assertSucceeds(ta.doc(B + 'cert/2026-12-13_s1').set(Object.assign(rec(ckA), { note: 'עדכון' })));
  await assertFails(ta.doc(B + 'cert/2026-12-13_s1').set(rec(ckC)), 'לא מעביר לכיתה אחרת');
  await assertFails(ta.doc(B + 'cert/2026-12-13_s9').set(rec(ckC)), 'לא יוצר בכיתה אחרת');
  await assertFails(ta.collection(B + 'cert').where('ck', '==', ckC).get());
  await assertFails(ta.collection(B + 'cert').get(), 'בלי סינון לכיתה — חסום');
  await assertFails(ta.doc(B + 'cert/2026-12-13_s1').delete());
  await assertFails(tm.collection(B + 'cert').where('ck', '==', ckA).get());
  await assertFails(tm.doc(B + 'cert/2026-12-13_s2').set(rec(ckA)));
  await assertFails(anon().collection(B + 'cert').get());
  await assertSucceeds(ad.collection(B + 'cert').get());
  await assertSucceeds(ad.doc(B + 'cert/2026-12-13_s9').set(rec(ckC)));
  await assertSucceeds(ad.doc(B + 'cert/2026-12-13_s9').delete());
});

// ---------- אסיפת הורים (meets): הורים בלי כניסה ----------
const MT = B + 'meets/MeetTest0001/';
const bid = n => 'ParentBooking' + String(n).padStart(12, '0');
const stamp = () => firebaseTs();
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
function firebaseTs() { return firebase.firestore.FieldValue.serverTimestamp(); }
const MEET = { title: 'אסיפת הורים', date: '2027-01-12', from: 1020, to: 1230, step: 10, times: [1020, 1030, 1040], open: true,
  cls: { c1: { n: 'א', i: 0, g: 'c1', k: { k1: 'תלמיד א', k2: 'תלמיד ב' } }, c2: { n: 'ד', i: 1, g: 'c2', k: { k3: 'תלמיד ג' } }, c3: { n: 'ה', i: 2, g: 'c2', k: { k4: 'תלמיד ד' } } } };
async function freshMeet(over) {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const c of ['slots', 'own', 'kids', 'bk', 'priv']) for (const d of (await db.collection(MT + c).get()).docs) await d.ref.delete();
    await db.doc(MT.slice(0, -1)).set(Object.assign({}, MEET, over)); await db.doc(MT + 'priv/map').set({ m: { k1: 's1' } });
  });
}
function book(db, b, c, k, g, t, skip = []) {
  const q = g + '_' + t, w = db.batch();
  if (!skip.includes('bk')) w.set(db.doc(MT + 'bk/' + b), { c, k, t, q, at: stamp() });
  if (!skip.includes('own')) w.set(db.doc(MT + 'own/' + q), { b });
  if (!skip.includes('slots')) w.set(db.doc(MT + 'slots/' + q), { x: 1 });
  if (!skip.includes('kids')) w.set(db.doc(MT + 'kids/' + k), { b });
  return w.commit();
}
function moveTo(db, b, q0, g, t, skip = []) {
  const q = g + '_' + t, w = db.batch();
  w.update(db.doc(MT + 'bk/' + b), { t, q, at: stamp() });
  if (!skip.includes('old')) { w.delete(db.doc(MT + 'own/' + q0)); w.delete(db.doc(MT + 'slots/' + q0)); }
  w.set(db.doc(MT + 'own/' + q), { b }); w.set(db.doc(MT + 'slots/' + q), { x: 1 });
  return w.commit();
}
test('אסיפת הורים: הורה קובע, משנה ומבטל; השעה הישנה משתחררת', async () => {
  await freshMeet(); const p = anon(), b = bid(1);
  await assertSucceeds(p.doc(MT.slice(0, -1)).get());
  await assertSucceeds(book(p, b, 'c1', 'k1', 'c1', 1020));
  await assertSucceeds(p.collection(MT + 'slots').get());
  await assertSucceeds(p.doc(MT + 'bk/' + b).get());
  await assertSucceeds(moveTo(p, b, 'c1_1020', 'c1', 1040));
  await assertSucceeds(book(p, bid(2), 'c1', 'k2', 'c1', 1020));
  const w = p.batch(); w.update(p.doc(MT + 'bk/' + b), { t: 0, q: '', at: stamp() });
  ['own/c1_1040', 'slots/c1_1040', 'kids/k1'].forEach(x => w.delete(p.doc(MT + x)));
  await assertSucceeds(w.commit());
  await assertSucceeds(book(p, bid(3), 'c1', 'k1', 'c1', 1040));
});
test('אסיפת הורים: שעה תפוסה, תלמיד שכבר נקבע לו, ולוח משותף — נחסמים; שני הורים יחד — רק אחד מצליח', async () => {
  await freshMeet(); const p = anon();
  await assertSucceeds(book(p, bid(1), 'c1', 'k1', 'c1', 1020));
  await assertFails(book(p, bid(2), 'c1', 'k2', 'c1', 1020));
  await assertFails(book(p, bid(3), 'c1', 'k1', 'c1', 1030));
  await assertSucceeds(book(p, bid(4), 'c2', 'k3', 'c2', 1020));
  await assertFails(book(p, bid(5), 'c3', 'k4', 'c2', 1020));
  await assertFails(moveTo(p, bid(1), 'c1_1020', 'c1', 1020));
  await freshMeet();
  const r = await Promise.allSettled([book(anon(), bid(6), 'c1', 'k1', 'c1', 1030), book(anon(), bid(7), 'c1', 'k2', 'c1', 1030)]);
  if (r.filter(x => x.status === 'fulfilled').length !== 1) throw new Error('בדיוק הורה אחד אמור להצליח');
});
test('אסיפת הורים: אי אפשר לזייף — כתיבה חלקית, שעה או כיתה לא נכונות, תפיסת שתי שעות', async () => {
  await freshMeet(); const p = anon();
  for (const s of ['bk', 'own', 'slots', 'kids']) await assertFails(book(p, bid(1), 'c1', 'k1', 'c1', 1020, [s]));
  await assertFails(book(p, bid(1), 'c1', 'k1', 'c1', 1025));
  await assertFails(book(p, bid(1), 'c1', 'k3', 'c1', 1020));
  await assertFails(book(p, bid(1), 'c1', 'k1', 'c2', 1020));
  await assertFails(book(p, 'short', 'c1', 'k1', 'c1', 1020));
  await assertSucceeds(book(p, bid(1), 'c1', 'k1', 'c1', 1020));
  await assertFails(moveTo(p, bid(1), 'c1_1020', 'c1', 1030, ['old']));
  await assertFails(p.doc(MT + 'slots/c1_1040').set({ x: 1 }));
  await assertFails(p.doc(MT + 'slots/c1_1020').delete());
  await assertFails(p.doc(MT + 'own/c1_1020').delete());
  await assertFails(p.doc(MT + 'kids/k1').delete());
});
test('אסיפת הורים: הורים ומורים לא רואים מי נרשם ולא משנים את האסיפה; אסיפה סגורה חסומה; מנהל — הכול', async () => {
  await freshMeet(); await assertSucceeds(book(anon(), bid(1), 'c1', 'k1', 'c1', 1020));
  for (const db of [anon(), as(USERS.teacherA.uid)]) {
    for (const c of ['bk', 'own', 'kids', 'priv']) await assertFails(db.collection(MT + c).get());
    await assertFails(db.doc(MT + 'own/c1_1020').get()); await assertFails(db.doc(MT + 'kids/k1').get());
    await assertFails(db.collection(B + 'meets').get()); await assertFails(db.doc(MT.slice(0, -1)).update({ open: false }));
    await assertFails(db.doc(MT + 'bk/' + bid(1)).delete());
  }
  const ad = as(USERS.admin.uid);
  await assertSucceeds(ad.collection(B + 'meets').get()); await assertSucceeds(ad.collection(MT + 'bk').get());
  await assertSucceeds(ad.doc(MT + 'own/c1_1030').set({ b: 'x' })); await assertSucceeds(ad.doc(MT + 'slots/c1_1030').set({ x: 1 }));
  const d = anon(), w2 = d.batch(); w2.delete(d.doc(MT + 'own/c1_1030')); w2.delete(d.doc(MT + 'slots/c1_1030'));
  await assertFails(w2.commit());
  await assertSucceeds(ad.doc(MT.slice(0, -1)).update({ open: false }));
  await assertFails(anon().doc(MT.slice(0, -1)).get()); await assertFails(anon().collection(MT + 'slots').get());
  await assertFails(book(anon(), bid(2), 'c1', 'k2', 'c1', 1040));
});
