import test from 'node:test';
import assert from 'node:assert/strict';
import {goalDeadlineReview,deadlineLabel} from '../src/lib/goalDeadlines.js';
test('V48 deadline review handles inclusive UTC window, missing dates and completed records',()=>{
  const goal=(id,due_date,status='In Progress')=>({id,title:'Goal '+id,due_date,status});
  const rows=[goal(1,'2026-12-26'),goal(2,'2026-12-27T00:00:00'),goal(3,'2027-01-03'),
    goal(4,'2027-01-04'),goal(5,null),goal(6,'2026-02-31'),goal(7,'2000-01-01','Completed'),goal(8,null,'Completed')];
  const result=goalDeadlineReview(rows,new Date('2026-12-27T23:59:00Z'));
  assert.deepEqual(result.buckets,{overdue:1,soon:2,later:1,undated:2,completed:2});
  assert.deepEqual(result.rows.map(row=>row.goal.id),[1,2,3,4,5,6,7,8]);
  assert.deepEqual(result.rows.map(deadlineLabel),['1 day overdue','Due today','Due in 7 days','Due in 8 days','No due date','Invalid due date','Completed','Completed']);
  assert.equal(rows[0].due_date,'2026-12-26');
});
test('V48 deadline ordering is independent of server order and does not change source goals',()=>{
  const rows=[{id:3,title:'B',due_date:'2027-01-01',status:'In Progress'},{id:2,title:'A',due_date:'2027-01-01',status:'Not Started'},{id:1,title:'Old',due_date:'2026-12-01',status:'In Progress'}];
  assert.deepEqual(goalDeadlineReview(rows,new Date('2026-12-27T00:01:00Z')).rows.map(row=>row.goal.id),[1,2,3]);
  assert.deepEqual(rows.map(row=>row.id),[3,2,1]);
  assert.equal(goalDeadlineReview([],new Date('2026-12-27T00:00:00Z')).rows.length,0);
});
