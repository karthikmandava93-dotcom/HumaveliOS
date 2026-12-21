import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'));
const entry = Object.keys(manifest).find(key => manifest[key].isEntry);
assert.ok(entry, 'Build entry must exist');
const initial = new Set();
function visit(key) {
  if (initial.has(key)) return;
  assert.ok(manifest[key], 'Missing manifest entry: ' + key);
  initial.add(key);
  for (const dependency of manifest[key].imports || []) visit(dependency);
}
visit(entry);
for (const page of ['AppShell', 'OverviewPage', 'PayrollPage', 'RecruitmentPage', 'AttendanceLeavePage', 'CompliancePoliciesPage', 'PulseSurveysPage']) {
  const key = 'src/pages/app/' + page + '.jsx';
  assert.ok(manifest[key]?.isDynamicEntry, page + ' must remain a dynamic entry');
  assert.ok(!initial.has(key), page + ' must not be in the initial static graph');
}
const bytes = [...new Set([...initial].map(key => manifest[key].file))].filter(file => file.endsWith('.js')).reduce((sum, file) => sum + readFileSync('dist/' + file).length, 0);
console.log('Initial static JavaScript: ' + bytes + ' bytes');
assert.ok(bytes < 412000, 'Initial static JS must remain below the V12.4.4 baseline (411.56 kB rounded) budget of 412000 bytes');
