// UTC day-based deadline buckets aligned with the API's recorded goal status.
export const DEADLINE_FILTERS = [
  ['overdue','Overdue'], ['soon','Due within 7 days'], ['later','Due later'],
  ['undated','No valid due date'], ['completed','Completed'],
];
const DAY=86400000;
function dayValue(value) {
  const date=String(value??'').slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const stamp=Date.parse(date+'T00:00:00Z');
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===date?stamp:null;
}
export function goalDeadlineReview(goals, now = new Date()) {
  const today=dayValue(now.toISOString());
  const buckets=Object.fromEntries(DEADLINE_FILTERS.map(([key])=>[key,0]));
  const rank=Object.fromEntries(DEADLINE_FILTERS.map(([key],index)=>[key,index]));
  const rows=goals.map(goal=>{
    const date=dayValue(goal.due_date);
    const days=date===null?null:(date-today)/DAY;
    const state=goal.status==='Completed'?'completed':days===null?'undated':days<0?'overdue':days<=7?'soon':'later';
    buckets[state]++;
    const target=date===null?null:new Date(date).toISOString().slice(0,10);
    return {goal,state,days,target};
  }).sort((a,b)=>rank[a.state]-rank[b.state]||(a.days??Infinity)-(b.days??Infinity)
    ||String(a.goal.title??'').localeCompare(String(b.goal.title??''))||String(a.goal.id).localeCompare(String(b.goal.id)));
  return {rows,buckets};
}
export function deadlineLabel(row) {
  if(row.state==='completed')return 'Completed';
  if(row.state==='undated')return row.goal.due_date?'Invalid due date':'No due date';
  if(row.days<0)return Math.abs(row.days)+' day'+(row.days===-1?'':'s')+' overdue';
  if(row.days===0)return 'Due today';
  return 'Due in '+row.days+' day'+(row.days===1?'':'s');
}
