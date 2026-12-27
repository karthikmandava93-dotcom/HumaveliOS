// Review only the already-authorized directory snapshot. No fuzzy identity matching or mutations.
export const REPORTING_STATES = [
  ['linked','Unique active match'],
  ['missing','No manager recorded'],
  ['unresolved','No directory match'],
  ['ambiguous','Multiple directory matches'],
  ['inactive','Inactive manager match'],
  ['self','Self-reporting reference'],
  ['cycle','Circular reporting line'],
  ['cycle_path','Reports into circular line'],
];

const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

export function reportingLineReview(employees) {
  const keys = new Map();
  for (const employee of employees) {
    for (const key of new Set([employee.employee_id, employee.email, employee.full_name].map(normalize).filter(Boolean))) {
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key).add(employee);
    }
  }
  const rows = employees.filter(employee=>employee.is_active===true).map(employee=>{
    const reference = normalize(employee.manager);
    const matches = reference ? [...(keys.get(reference) || [])] : [];
    const manager = matches.length === 1 ? matches[0] : null;
    const state = !reference ? 'missing' : !matches.length ? 'unresolved' : matches.length>1 ? 'ambiguous'
      : manager.id === employee.id ? 'self' : manager.is_active !== true ? 'inactive' : 'linked';
    return {employee, manager, state, matchCount:matches.length};
  });
  const byId = new Map(rows.map(row=>[row.employee.id,row]));
  // Walk each chain iteratively; finalized paths are reused. A link to a self-reference
  // is considered a path into a circular line, but the self-reference retains its own label.
  const finalized = new Set();
  for (const start of rows) {
    if (finalized.has(start.employee.id)) continue;
    const path = [];
    const local = new Map();
    let current = start;
    let leadsToCycle = false;
    let cycleStart = -1;
    while (current) {
      const id = current.employee.id;
      if (local.has(id)) { cycleStart = local.get(id); leadsToCycle=true; break; }
      if (finalized.has(id) || current.state !== 'linked') {
        leadsToCycle = ['cycle','cycle_path','self'].includes(current.state);
        break;
      }
      local.set(id,path.length);
      path.push(current);
      current = byId.get(current.manager.id);
    }
    path.forEach((row,index)=>{
      if (leadsToCycle) row.state = cycleStart>=0 && index>=cycleStart ? 'cycle' : 'cycle_path';
      finalized.add(row.employee.id);
    });
    finalized.add(start.employee.id);
  }
  const counts = Object.fromEntries(REPORTING_STATES.map(([key])=>[key,0]));
  for (const row of rows) counts[row.state]++;
  return {rows, counts};
}

/** Suggestions are based only on the already-authorized directory. They do not grant access. */
export function managerReferenceReview(employees, value, selfId) {
  const term = normalize(value);
  if (!term) return {state:'missing', suggestions:[], count:0};
  const keys = new Map();
  const aliases = employee => new Set([employee.employee_id, employee.email, employee.full_name].map(normalize).filter(Boolean));
  for (const employee of employees) {
    for (const alias of aliases(employee)) {
      if (!keys.has(alias)) keys.set(alias, new Set());
      keys.get(alias).add(employee.id);
    }
  }
  const ids = keys.get(term) || new Set();
  const match = ids.size === 1 ? employees.find(employee => ids.has(employee.id)) : null;
  const state = ids.size > 1 ? 'ambiguous' : !match ? 'unresolved'
    : match.id === selfId ? 'self' : match.is_active !== true ? 'inactive' : 'linked';
  const suggestions = employees.filter(employee => employee.id !== selfId && employee.is_active === true
    && normalize(employee.employee_id) && keys.get(normalize(employee.employee_id))?.size === 1
    && [...aliases(employee)].some(alias => alias.includes(term)))
    .sort((a,b)=>String(a.full_name).localeCompare(String(b.full_name))||String(a.employee_id).localeCompare(String(b.employee_id)));
  return {state,suggestions:suggestions.slice(0,10),count:suggestions.length};
}
