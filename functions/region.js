'use strict';
// אזור פעולות השרת: הפרויקט הישן נשאר בבלגיה, כל פרויקט אחר (המעבר לישראל) — תל אביב.
// אותו כלל נמצא ב-index.html (AC_FN_REGION) וב-clock.html (FN_REGION). בדיקה: migrate/tests/config.test.mjs
const regionFor = projectId => projectId === 'nihul-mosad' ? 'europe-west1' : 'me-west1';
function projectId(env) {
  if (env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT) return env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  try { return JSON.parse(env.FIREBASE_CONFIG).projectId || 'nihul-mosad'; } catch (e) { return 'nihul-mosad'; }
}
module.exports = { regionFor, REGION: regionFor(projectId(process.env)) };
