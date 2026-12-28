// מחליף את פרטי החיבור באתר (index.html + clock.html) לפרויקט החדש, ומקדם את מספר הגרסה כדי שכל המכשירים יתעדכנו.
//   node switch-config.mjs config.json      (הקובץ: ה-firebaseConfig שהמסוף נותן, כ-JSON)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const NEED = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
export function switchFiles(files, cfg) {
  NEED.forEach(k => { if (typeof cfg[k] !== 'string' || !cfg[k]) throw new Error('חסר בהגדרות: ' + k); });
  if (cfg.projectId === 'nihul-mosad') throw new Error('זה הפרויקט הישן');
  const line = 'const FB_CONFIG=' + JSON.stringify(Object.fromEntries(NEED.map(k => [k, cfg[k]]))) + ';', out = {};
  const once = (s, re, f, what) => { if ((s.match(new RegExp(re.source, 'g')) || []).length !== 1) throw new Error('לא נמצא בדיוק פעם אחת: ' + what); return s.replace(re, f); };
  for (const f of ['index.html', 'clock.html']) out[f] = once(files[f], /const FB_CONFIG=\{[\s\S]*?\};/, () => line, f + ' FB_CONFIG');
  const ver = +files['index.html'].match(/const APP_VER=(\d+);/)[1];
  out['index.html'] = once(out['index.html'], /const APP_VER=\d+;/, () => 'const APP_VER=' + (ver + 1) + ';', 'APP_VER');
  out['sw.js'] = once(files['sw.js'], /tt-app-v\d+/, () => 'tt-app-v' + (ver + 1), 'sw.js');
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = Object.fromEntries(['index.html', 'clock.html', 'sw.js'].map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')]));
  const out = switchFiles(files, JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
  Object.entries(out).forEach(([f, s]) => fs.writeFileSync(path.join(root, f), s));
  console.log('הוחלף. בדקו git diff לפני שממשיכים.');
}
