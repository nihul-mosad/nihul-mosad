// רץ רק מול האמולטור: שני פרויקטי demo- שלא קיימים בענן
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint } from 'firebase-admin/firestore';
import { copyAll, fingerprint, diff, same, checkProjects } from '../copy.mjs';
import { buildSeed } from '../../safety-net/seed.mjs';
assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'חייב אמולטור');
const A = initializeApp({ projectId: 'demo-src' }, 'a'), B = initializeApp({ projectId: 'demo-dst' }, 'b');
const src = getFirestore(A), dst = getFirestore(B);
after(async () => { await deleteApp(A); await deleteApp(B); });

test('העתקה מלאה: מוסד הבדיקה, עומק, הורה חסר, עברית וכל סוגי הנתונים', async () => {
  const { docs } = buildSeed();
  for (const [p, d] of Object.entries(docs)) await src.doc(p).set(d);
  await src.doc('insts/demo/assist/u1/packs/P1').set({ a: 1 });           // assist/u1 עצמו לא קיים כמסמך
  await src.doc('insts/demo/x/כיתה א׳').set({ t: new Timestamp(5, 7000), g: new GeoPoint(1, 2), b: Buffer.from([1, 2]), r: src.doc('insts/demo'), n: null, f: 1.5, l: [{ 'מפתח': [] }], e: {} });
  for (let i = 0; i < 450; i++) await src.doc('insts/demo/log/l' + i).set({ i });   // יותר ממנה אחת
  const before = await fingerprint(src), n = await copyAll(src, dst);
  assert.equal(n, before.size);
  assert.ok(n >= Object.keys(docs).length + 452);
  assert.ok(same(diff(before, await fingerprint(dst))));
  assert.ok(same(diff(before, await fingerprint(src))), 'המקור לא השתנה');
  assert.equal((await dst.doc('insts/demo/x/כיתה א׳').get()).data().r.firestore, dst, 'הפניות מצביעות על המסד החדש');
});
test('ההשוואה תופסת שינוי, חוסר ועודף', async () => {
  await dst.doc('insts/demo/log/l1').set({ i: 999 }); await dst.doc('insts/demo/log/l2').delete(); await dst.doc('insts/demo/log/new').set({ i: 1 });
  assert.deepEqual(diff(await fingerprint(src), await fingerprint(dst)), { missing: ['insts/demo/log/l2'], extra: ['insts/demo/log/new'], changed: ['insts/demo/log/l1'] });
});
test('יעד לא ריק, או הפרויקט הישן כיעד — נעצר', async () => {
  await assert.rejects(copyAll(src, dst), /לא ריק/);
  assert.throws(() => checkProjects('x', 'nihul-mosad')); assert.throws(() => checkProjects('x', 'x'));
});
