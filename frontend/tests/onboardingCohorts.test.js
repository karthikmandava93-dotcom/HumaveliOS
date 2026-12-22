import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarDate,cohortKey,cohortOptions,onboardingCohortSnapshot} from '../src/lib/onboardingCohorts.js';

const p1={created_at:'2026-11-03T12:00:00',target_date_30:'2026-12-01',target_date_60:'2026-12-22',target_date_90:'2026-02-31',tasks:[
  {phase:'day_30',is_completed:true},{phase:'day_30',is_completed:false},{phase:'day_60',is_completed:false},{phase:'day_90',is_completed:false},{phase:'strange',is_completed:true}
]};
const p2={created_at:'2026-11-09',target_date_30:'2026-11-30',tasks:[{phase:'day_30',is_completed:true}]};
const p3={created_at:'2026-12-03',tasks:[]};
const p4={created_at:'not a date',tasks:[{phase:'day_30',is_completed:false}]};
test('V20 cohorts use valid creation months and preserve missing dates',()=>{
  assert.equal(calendarDate('2026-02-31'),null);
  assert.equal(calendarDate('2024-02-29'), '2024-02-29');
  assert.equal(cohortKey(p4),'unrecorded');
  assert.deepEqual(cohortOptions([p1,p2,p3,p4]),['2026-12','2026-11','unrecorded']);
});
test('V20 snapshot respects selected cohort, real denominators, target dates and no-task entries',()=>{
  const data=onboardingCohortSnapshot([p1,p2,p3,p4],'2026-11','2026-12-22');
  assert.equal(data.planCount,2);
  assert.equal(data.completePlans,1);
  assert.equal(data.noTaskPlans,0);
  assert.equal(data.unknownPhaseTasks,1);
  assert.deepEqual(data.phases.map(({assigned,completed,overdue,missingTarget,noTasks,percentage})=>[assigned,completed,overdue,missingTarget,noTasks,percentage]),[[3,2,1,0,0,67],[1,0,0,0,1,0],[1,0,0,1,1,0]]);
  const all=onboardingCohortSnapshot([p1,p2,p3,p4],'all','2026-12-22');
  assert.equal(all.planCount,4);
  assert.equal(all.noTaskPlans,1);
  assert.equal(all.phases[0].missingTarget,1);
  const empty=onboardingCohortSnapshot([p3],'2026-12','2026-12-22');
  assert.equal(empty.completePlans,0);
  assert.equal(empty.phases[0].percentage,null);
  assert.equal(empty.phases[0].overdue,0);
  assert.equal(empty.phases[0].noTasks,1);
  assert.equal(onboardingCohortSnapshot([p4],'unrecorded','2026-12-22').planCount,1);
});
