// העתקת כל Firestore מפרויקט לפרויקט, והשוואה מסמך מול מסמך.
//   node copy.mjs --from nihul-mosad --to <פרויקט-חדש>             בדיקה בלבד: סופר, לא כותב
//   node copy.mjs --from nihul-mosad --to <פרויקט-חדש> --write     מעתיק ואז משווה
//   node copy.mjs --from nihul-mosad --to <פרויקט-חדש> --verify    רק משווה
// הגנות: המקור נקרא בלבד; היעד לעולם אינו nihul-mosad; כתיבה רק ליעד ריק שנמצא ב-me-west1.
// הפלט הוא מספרים ונתיבי מסמכים בלבד — בלי תוכן של תלמידים.
import { initializeApp, deleteApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp, GeoPoint, DocumentReference } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const OLD = 'nihul-mosad', REGION = 'me-west1';
const byPath = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function checkProjects(from, to) {
  if (!from || !to) throw new Error('חסר --from או --to');
  if (from === to) throw new Error('המקור והיעד זהים');
  if (to === OLD) throw new Error('אסור לכתוב לפרויקט הישן');
}
// listDocuments מחזיר גם "הורה" שאינו קיים כמסמך אבל יש תחתיו נתונים (למשל assist/{uid})
export async function* walk(parent) {
  for (const col of await parent.listCollections()) {
    const refs = await col.listDocuments();
    for (let i = 0; i < refs.length; i += 200) {
      const part = refs.slice(i, i + 200);
      for (const snap of await col.firestore.getAll(...part)) {
        if (snap.exists) yield snap;
        yield* walk(snap.ref);
      }
    }
  }
}
// הפניה למסמך חייבת להצביע על המסד החדש; כל שאר הסוגים עוברים כמו שהם
export function remap(v, dst) {
  if (v instanceof DocumentReference) return dst.doc(v.path);
  if (Array.isArray(v)) return v.map(x => remap(x, dst));
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, remap(x, dst)]));
  return v;
}
function canon(v) {
  if (v === null) return 'n';
  if (v instanceof Timestamp) return 'ts:' + v.seconds + '.' + v.nanoseconds;
  if (v instanceof GeoPoint) return 'geo:' + v.latitude + ',' + v.longitude;
  if (v instanceof DocumentReference) return 'ref:' + v.path;
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return 'b:' + Buffer.from(v).toString('base64');
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (typeof v === 'object') {
    if (Object.getPrototypeOf(v) !== Object.prototype) throw new Error('סוג נתון לא מוכר: ' + v.constructor.name);
    return '{' + Object.keys(v).sort(byPath).map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return typeof v + ':' + (Object.is(v, -0) ? '-0' : JSON.stringify(v) + (typeof v === 'number' && !Number.isFinite(v) ? String(v) : ''));
}
export async function fingerprint(db) {
  const m = new Map();
  for await (const s of walk(db)) m.set(s.ref.path, createHash('sha256').update(canon(s.data())).digest('hex'));
  return m;
}
export function diff(a, b) {
  return {
    missing: [...a.keys()].filter(k => !b.has(k)).sort(byPath),
    extra: [...b.keys()].filter(k => !a.has(k)).sort(byPath),
    changed: [...a.keys()].filter(k => b.has(k) && a.get(k) !== b.get(k)).sort(byPath)
  };
}
export const same = d => !d.missing.length && !d.extra.length && !d.changed.length;
export async function copyAll(src, dst) {
  if ((await dst.listCollections()).length) throw new Error('היעד לא ריק — עוצר בלי לכתוב');
  const w = dst.bulkWriter(); let n = 0; const failed = [];
  w.onWriteError(e => e.failedAttempts < 5);
  for await (const s of walk(src)) { n++; w.create(dst.doc(s.ref.path), remap(s.data(), dst)).catch(() => failed.push(s.ref.path)); }
  await w.close();
  if (failed.length) throw new Error(failed.length + ' מסמכים לא נכתבו: ' + failed.slice(0, 10).join(', '));
  return n;
}
async function location(cred, project) {
  const { access_token } = await cred.getAccessToken();
  const r = await fetch('https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)', { headers: { authorization: 'Bearer ' + access_token, 'x-goog-user-project': project } });
  if (!r.ok) throw new Error('לא הצלחתי לקרוא את מיקום המסד (' + r.status + ')');
  return (await r.json()).locationId;
}
async function main(argv) {
  const val = k => { const i = argv.indexOf(k); return i < 0 ? '' : argv[i + 1]; };
  const from = val('--from'), to = val('--to'), write = argv.includes('--write'), verify = argv.includes('--verify');
  checkProjects(from, to);
  const credential = applicationDefault();
  const loc = await location(credential, to);
  console.log('מיקום היעד: ' + loc);
  if (loc !== REGION) throw new Error('היעד אינו בתל אביב (' + REGION + ') — עוצר');
  const A = initializeApp({ credential, projectId: from }, 'src'), B = initializeApp({ credential, projectId: to }, 'dst');
  const src = getFirestore(A), dst = getFirestore(B);
  try {
    if (!write && !verify) {
      const by = {}; let n = 0;
      for await (const s of walk(src)) { n++; const p = s.ref.path.split('/'); const k = p.filter((_, i) => i % 2 === 0).join('/'); by[k] = (by[k] || 0) + 1; }
      console.table(by); console.log('סה"כ ' + n + ' מסמכים. לא נכתב דבר.'); return;
    }
    if (write) console.log('הועתקו ' + await copyAll(src, dst) + ' מסמכים');
    const a = await fingerprint(src), b = await fingerprint(dst), d = diff(a, b);
    console.log('מקור ' + a.size + ' · יעד ' + b.size + ' · חסרים ' + d.missing.length + ' · עודפים ' + d.extra.length + ' · שונים ' + d.changed.length);
    if (!same(d)) { console.log(JSON.stringify(d, null, 1)); throw new Error('ההשוואה נכשלה — לא לעבור'); }
    console.log('ההשוואה עברה: כל המסמכים זהים.');
  } finally { await deleteApp(A); await deleteApp(B); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2)).catch(e => { console.error('נעצר: ' + e.message); process.exit(1); });
