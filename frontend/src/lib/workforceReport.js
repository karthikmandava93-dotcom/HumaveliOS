// Fixed allowlist of aggregate metrics; never export arbitrary API fields or employee records.
const sections = [
  ['workforce', 'Workforce overview', a => [
    ['Total employees', a.total_employees, 'employees'],
    ['Active rate', a.active_rate, '%'],
    ['Verified active planning baseline', a.planning_active_headcount, 'employees'],
    ['Marked-active planning exclusions', a.planning_active_exclusions, 'employees'],
    ['Average tenure', a.average_tenure_months, 'months'],
    ['Tenure sample size', a.tenure_sample_count, 'employees'],
    ['Tenure exclusions', a.tenure_excluded_count, 'employees'],
    ['Future joining dates (not actual joins)', a.future_joiners, 'employees'],
    ['Future exit dates (not completed exits)', a.lifecycle?.future_exit_records, 'employees'],
    ['Recent joiners (90 days)', a.recent_joiners_90_days, 'employees'],
    ['Recorded exits', a.lifecycle?.recorded_exits, 'employees'],
  ]],
  ['department', 'Department breakdown', a => counts(a.department_breakdown, 'employees')],
  ['tenure', 'Tenure distribution', a => counts(a.tenure_distribution, 'employees')],
  ['lifecycle', 'Lifecycle status', a => counts(a.lifecycle?.status_breakdown, 'employees')],
  ['quality', 'Data quality', a => counts(a.data_quality, 'missing records')],
  ['hiring', 'Hiring funnel reach', a => counts(a.recruitment?.funnel_intelligence?.stage_reach, 'candidates')],
];

function counts(data, unit) {
  return Object.entries(data || {}).map(([label, value]) => [label, value, unit]);
}

export function reportSections(analytics, role) {
  if (!['admin', 'hr', 'manager'].includes(role) || !analytics) return [];
  return sections
    .filter(([key]) => key !== 'hiring' || (role === 'hr' && analytics.recruitment?.funnel_intelligence?.stage_reach))
    .map(([key, label, extract]) => ({
      key, label,
      rows: extract(analytics)
        .filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value >= 0)
        .map(([metric, value, unit]) => ({ section: label, metric, value, unit })),
    }))
    .filter(section => section.rows.length > 0);
}

export function reportRows(available, selected) {
  return available.filter(section => selected.includes(section.key)).flatMap(section => section.rows);
}

// Treat labels as text in spreadsheet tools, escape embedded quotes and preserve Unicode.
// A leading apostrophe neutralizes formulas, including whitespace-prefixed operators.
function csvCell(value) {
  if (typeof value === 'number') return String(value);
  let safe = String(value);
  if (/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(safe)) safe = "'" + safe;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function reportCsv(rows) {
  return '\uFEFF' + [
    ['Section', 'Metric', 'Value', 'Unit'],
    ...rows.map(row => [row.section, row.metric, row.value, row.unit]),
  ].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}


// Browser-local templates hold only section identifiers, never metric values or employee data.
export const MAX_REPORT_TEMPLATES = 10;
export function reportTemplateStorageKey(userId, role) {
  if (!['admin', 'hr', 'manager'].includes(role) || !/^\d+$/.test(String(userId ?? ''))) return null;
  return 'humavelios:report-templates:v1:' + role + ':' + String(userId);
}

export function normalizeReportTemplates(input, role) {
  if (!Array.isArray(input) || !['admin', 'hr', 'manager'].includes(role)) return [];
  const allowed = new Set(sections.map(([key]) => key).filter(key => key !== 'hiring' || role === 'hr'));
  const output = [];
  const names = new Set();
  for (const item of input.slice(0, 100)) {
    if (!item || typeof item.name !== 'string' || !Array.isArray(item.keys)) continue;
    const name = item.name.trim();
    if (!name || name.length > 48 || names.has(name.toLowerCase())) continue;
    const keys = [...new Set(item.keys.filter(key => allowed.has(key)))];
    if (!keys.length) continue;
    names.add(name.toLowerCase());
    output.push({ name, keys });
    if (output.length >= MAX_REPORT_TEMPLATES) break;
  }
  return output;
}

export function loadReportTemplates(storage, key, role) {
  if (!key) return [];
  try { return normalizeReportTemplates(JSON.parse(storage.getItem(key) || '[]'), role); }
  catch { return []; }
}
