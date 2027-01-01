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

// ---------- הערכה מאירה (eval) ----------
test('הערכה מאירה: מחנך כותב רק לכיתה שלו ורק בתקופה פתוחה; לא מוחק ולא משנה תקופות; מנהל הכול', async () => {
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore();
    await db.doc(B + 'eval/cfg').set({ cur: '2026A', per: { '2026A': { open: true }, '2025B': { open: false } } });
    for (const p of ['2026A', '2025B']) for (const c of CLASSES.slice(0, 2)) await db.doc(B + 'eval/' + p + '_' + keyify(c)).set({ m: { s1: { st: 'draft' } } }); });
  const t = as(USERS.teacherA.uid), m = as(USERS.teacherMath.uid), ad = as(USERS.admin.uid), own = keyify(CLASSES[0]), oth = keyify(CLASSES[1]);
  await assertSucceeds(t.doc(B + 'eval/cfg').get()); await assertFails(t.doc(B + 'eval/cfg').update({ cur: '2025B' })); await assertFails(anon().doc(B + 'eval/cfg').get());
  await assertSucceeds(t.doc(B + 'eval/2026A_' + own).get()); await assertSucceeds(t.doc(B + 'eval/2026A_' + own).set({ m: { s1: { b: { b1: 2 } } } }, { merge: true }));
  await assertFails(t.doc(B + 'eval/2026A_' + oth).get()); await assertFails(t.doc(B + 'eval/2026A_' + oth).set({ m: {} }, { merge: true })); await assertFails(t.collection(B + 'eval').get());
  await assertSucceeds(t.doc(B + 'eval/2025B_' + own).get()); await assertFails(t.doc(B + 'eval/2025B_' + own).set({ m: { s1: { st: 'done' } } }, { merge: true })); await assertFails(t.doc(B + 'eval/2027A_' + own).set({ m: {} }));
  await assertFails(t.doc(B + 'eval/2026A_' + own).delete()); await assertFails(t.doc(B + 'eval/2026A_' + own).set({ x: 1 }, { merge: true }));
  await assertFails(m.doc(B + 'eval/2026A_' + own).get()); await assertFails(anon().doc(B + 'eval/2026A_' + own).get()); await assertFails(t.doc('insts/other/eval/2026A_' + own).get());
  await assertSucceeds(ad.doc(B + 'eval/2025B_' + own).set({ m: { s1: { st: 'done' } } }, { merge: true })); await assertSucceeds(ad.doc(B + 'eval/cfg').update({ cur: '2026A' }));
});
