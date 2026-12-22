import test from 'node:test';
import assert from 'node:assert/strict';
import { reportSections, reportRows, reportCsv } from '../src/lib/workforceReport.js';

const fixture = {
  total_employees: 3, active_rate: 100, average_tenure_months: null, recent_joiners_90_days: 0,
  lifecycle: { recorded_exits: 0, status_breakdown: { Active: 3 } },
  department_breakdown: { 'Operations': 2, 'Finance': 1, bad: null, invalid: -1 },
  data_quality: { email: 0 },
  recruitment: { funnel_intelligence: { stage_reach: { Applied: 9 } } },
  employee_records: [{ email: 'private@example.com' }],
};
test('only authorized roles receive the aggregate allowlist; recruitment is HR-only', () => {
  assert.deepEqual(reportSections(fixture, 'employee'), []);
  assert.deepEqual(reportSections(fixture, null), []);
  assert.ok(reportSections(fixture, 'hr').some(s => s.key === 'hiring'));
  for (const role of ['manager', 'admin']) assert.ok(!reportSections(fixture, role).some(s => s.key === 'hiring'));
  assert.ok(!JSON.stringify(reportSections(fixture, 'hr')).includes('private@example.com'));
});
test('selection preserves exact numeric values, zero and order without inventing missing metrics', () => {
  const available = reportSections(fixture, 'hr');
  const rows = reportRows(available, ['workforce', 'department', 'unlisted']);
  assert.equal(rows.length, 6);
  assert.equal(rows.find(r => r.metric === 'Recent joiners (90 days)').value, 0);
  assert.ok(!rows.some(r => ['Average tenure', 'bad', 'invalid'].includes(r.metric)));
  assert.deepEqual(reportRows(available, []), []);
});
test('CSV quotes labels, uses CRLF, preserves Unicode and neutralizes spreadsheet formulas', () => {
  const labels = ['=SUM(1,2)', '  +1', '-42', '@SUM(A1)', '\ttext', '\nX', 'हिंदी, "HR"'];
  const rows = labels.map(metric => ({section:'Department',metric,value:0,unit:'employees'}));
  const csv = reportCsv(rows);
  assert.ok(csv.startsWith('\uFEFF"Section","Metric","Value","Unit"\r\n'));
  for (const label of labels.slice(0,6)) assert.ok(csv.includes('"' + "'" + label + '"'));
  assert.ok(csv.includes('"हिंदी, ""HR""",0,"employees"'));
  assert.ok(csv.endsWith('\r\n'));
});
