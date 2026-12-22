// Snapshot-only analytics over existing authorized onboarding records.
// A cohort is the UTC date-only plan-creation month, never a presumed employee joining month.
export const ONBOARDING_PHASES = [
  { key:'day_30', label:'Days 1–30', target:'target_date_30' },
  { key:'day_60', label:'Days 31–60', target:'target_date_60' },
  { key:'day_90', label:'Days 61–90', target:'target_date_90' },
];

export function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value)) return null;
  const candidate = value.slice(0,10);
  const date = new Date(candidate + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === candidate ? candidate : null;
}

export function cohortKey(plan) {
  return calendarDate(plan?.created_at)?.slice(0,7) || 'unrecorded';
}

export function cohortOptions(plans) {
  const keys = [...new Set(plans.map(cohortKey))];
  return keys.filter(key=>key!=='unrecorded').sort().reverse().concat(keys.includes('unrecorded') ? ['unrecorded'] : []);
}

export function onboardingCohortSnapshot(plans, cohort, asOf) {
  const today = calendarDate(asOf);
  const scoped = plans.filter(plan => cohort === 'all' || cohortKey(plan) === cohort);
  const phases = ONBOARDING_PHASES.map(phase => ({
    key:phase.key,label:phase.label,assigned:0,completed:0,overdue:0,missingTarget:0,noTasks:0,
  }));
  let completePlans = 0;
  let noTaskPlans = 0;
  let unknownPhaseTasks = 0;
  for (const plan of scoped) {
    const tasks = Array.isArray(plan.tasks) ? plan.tasks : [];
    if (!tasks.length) noTaskPlans++;
    else if (tasks.every(task => task.is_completed === true)) completePlans++;
    const byPhase = new Map(phases.map(phase=>[phase.key,[]]));
    for (const task of tasks) {
      if (byPhase.has(task.phase)) byPhase.get(task.phase).push(task);
      else unknownPhaseTasks++;
    }
    ONBOARDING_PHASES.forEach((phase,i)=>{
      const row = phases[i];
      const phaseTasks = byPhase.get(phase.key);
      if (!phaseTasks.length) { row.noTasks++; return; }
      const done = phaseTasks.filter(task=>task.is_completed===true).length;
      row.assigned += phaseTasks.length;
      row.completed += done;
      if (done === phaseTasks.length) return;
      const target = calendarDate(plan[phase.target]);
      if (!target || !today) row.missingTarget++;
      else if (target < today) row.overdue++;
    });
  }
  return {
    planCount:scoped.length, completePlans, noTaskPlans, unknownPhaseTasks,
    phases:phases.map(row=>({...row,percentage:row.assigned ? Math.round(100*row.completed/row.assigned) : null})),
  };
}
